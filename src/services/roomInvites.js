const roomKey = (meetingId) => `forum-erp.room.${meetingId}`;
const ROOM_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MEETING_ID = /^[a-z0-9._-]{1,100}$/i;

export function openHostedRoom(meeting, organizer) {
  const existing = getHostedRoom(meeting.id);
  if (existing && existing.organizer !== organizer) return existing.id;
  const room = { ...existing, id: existing?.id || crypto.randomUUID(), meeting, organizer };
  localStorage.setItem(roomKey(meeting.id), JSON.stringify(room));
  return room.id;
}

export function getHostedRoom(meetingId) {
  try {
    const room = JSON.parse(localStorage.getItem(roomKey(meetingId)) || 'null');
    return room && ROOM_ID.test(room.id) && room.meeting?.id === meetingId ? room : null;
  } catch {
    return null;
  }
}

export function saveRoomInvitees(meetingId, roomId, organizer, invitees) {
  const room = getHostedRoom(meetingId);
  if (!room || room.id !== roomId || room.organizer !== organizer) throw new Error('Изменять список может организатор.');
  localStorage.setItem(roomKey(meetingId), JSON.stringify({ ...room, invitees }));
}

export function getUnscheduledRooms(organizer) {
  const rooms = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith('forum-erp.room.')) continue;
    const room = getHostedRoom(key.slice('forum-erp.room.'.length));
    if (room?.organizer === organizer && room.meeting.date && !room.meeting.start) {
      rooms.push(room.meeting);
    }
  }
  return rooms;
}

export function createRoomInvite(href, roomId, meeting) {
  const url = new URL(href);
  url.hash = new URLSearchParams({
    call: roomId,
    meeting: meeting.id,
    title: meeting.title.slice(0, 140),
  }).toString();
  return url.href;
}

export function readRoomInvite(href) {
  const params = new URLSearchParams(new URL(href).hash.slice(1));
  const id = params.get('call') || '';
  const meetingId = params.get('meeting') || '';
  if (!ROOM_ID.test(id) || !MEETING_ID.test(meetingId)) return null;
  return { id, meetingId, title: (params.get('title') || '').trim().slice(0, 140) || 'Встреча по приглашению' };
}
