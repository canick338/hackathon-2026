import { calculateMeetingCost, timeToMinutes } from './api';

function overlaps(start, end, otherStart, otherEnd) {
  return start < otherEnd && otherStart < end;
}

export function analyzeMeeting(meeting, meetings, employees, rooms, request) {
  const start = timeToMinutes(meeting.start);
  const end = timeToMinutes(meeting.end);
  const duration = end - start;
  const participantIds = new Set(meeting.participants);
  const room = rooms.find((item) => item.id === meeting.room_id);
  const warnings = [];

  for (const other of meetings) {
    if (other.id === meeting.id || !overlaps(start, end, timeToMinutes(other.start), timeToMinutes(other.end))) continue;
    const shared = other.participants.some((id) => participantIds.has(id));
    const sameRoom = meeting.room_id && other.room_id === meeting.room_id;
    if (shared || sameRoom) {
      const reason = shared && sameRoom ? 'Участники и переговорная заняты' : shared ? 'Пересечение по участникам' : 'Переговорная занята';
      warnings.push(`${reason} · «${other.title}»`);
    }
  }

  for (const person of employees.filter((item) => participantIds.has(item.id))) {
    if (person.mode === 'day_off') {
      warnings.push(`${person.name} · выходной`);
      continue;
    }
    if (person.work_hours && (start < timeToMinutes(person.work_hours[0]) || end > timeToMinutes(person.work_hours[1]))) {
      warnings.push(`${person.name} · встреча выходит за рабочие часы`);
    }
    if (person.lunch_break && overlaps(start, end, ...person.lunch_break.map(timeToMinutes))) {
      warnings.push(`${person.name} · пересечение с обедом`);
    }
    if (person.mode === 'remote' && meeting.format === 'in_person') {
      warnings.push(`${person.name} · удалённая работа при очном формате`);
    }
    if (!meeting.isExternal && person.busy_slots?.some((slot) =>
      slot.meeting_id.startsWith('EXT-') && overlaps(start, end, timeToMinutes(slot.start), timeToMinutes(slot.end))
    )) {
      warnings.push(`${person.name} · пересечение с внешним слотом`);
    }
  }

  const missingParticipants = request?.required_participants?.filter((id) => !participantIds.has(id)) || [];
  if (missingParticipants.length) {
    const names = missingParticipants.map((id) => employees.find((employee) => employee.id === id)?.name || id);
    warnings.push(`Отсутствуют обязательные участники · ${names.join(', ')}`);
  }

  if (room) {
    const seats = meeting.format === 'hybrid'
      ? [...participantIds].filter((id) => employees.find((employee) => employee.id === id)?.mode !== 'remote').length
      : participantIds.size;
    if (seats > room.capacity) warnings.push(`В переговорной ${room.capacity} мест, очных участников — ${seats}`);
    const missingEquipment = request?.required_equipment?.filter((item) => !room.equipment.includes(item)) || [];
    if (missingEquipment.length) warnings.push(`В переговорной нет оборудования · ${missingEquipment.join(', ')}`);
  }

  return {
    duration,
    participantCount: participantIds.size,
    personMinutes: duration * participantIds.size,
    cost: meeting.isExternal ? null : calculateMeetingCost([...participantIds], meeting.start, meeting.end),
    warnings,
  };
}

export function localDate(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function comparePriority(a, b) {
  return (a.priority ?? 5) - (b.priority ?? 5);
}

export function compareTasks(a, b) {
  return Number(a.done) - Number(b.done)
    || comparePriority(a, b)
    || (a.due || '9999-12-31').localeCompare(b.due || '9999-12-31')
    || a.title.localeCompare(b.title, 'ru');
}
