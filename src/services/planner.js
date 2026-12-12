import { minutesToTime, timeToMinutes } from './scheduleTime.js';

export const STRATEGIES = [
  { id: 'priority', label: 'Важные встречи', hint: 'Сначала P1–P2 и встречи с узким окном' },
  { id: 'max_count', label: 'Больше встреч', hint: 'Сначала короткие встречи и небольшие группы' },
  { id: 'compactness', label: 'Плотный график', hint: 'Ставит встречи ближе к занятым слотам' },
  { id: 'heavy_first', label: 'Сложные встречи', hint: 'Сначала длинные встречи с большим составом' },
];

const FORMAT_LABELS = { in_person: 'очно', hybrid: 'гибрид', online: 'онлайн' };
const overlaps = (start, end, otherStart, otherEnd) => start < otherEnd && otherStart < end;
const hitsSlot = (start, end, slot) => overlaps(start, end, timeToMinutes(slot.start), timeToMinutes(slot.end));
const isTime = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

function contextFor({ workday, employees, rooms, managedMeetingIds = [], meetings, allRequests = [] }, schedule = meetings) {
  const managed = new Set([...managedMeetingIds, ...meetings.map((item) => item.id)]);
  const byId = (items) => new Map(items.map((item) => [
    item.id, { ...item, blocks: (item.busy_slots || []).filter((slot) => !managed.has(slot.meeting_id)) },
  ]));
  return {
    start: timeToMinutes(workday.start), end: timeToMinutes(workday.end), step: workday.slot_minutes,
    people: byId(employees), rooms: byId(rooms), schedule,
    requests: new Map(allRequests.map((request) => [request.id, request])),
  };
}

function duration(context, request) {
  return Math.ceil(request.duration_min / context.step) * context.step;
}

function requestError(context, request) {
  if (!request.required_participants?.length) return 'Укажите хотя бы одного обязательного участника.';
  const unknown = request.required_participants.filter((id) => !context.people.has(id));
  if (unknown.length) return `Неизвестные участники: ${unknown.join(', ')}.`;
  if (!Number.isFinite(request.duration_min) || request.duration_min <= 0 || duration(context, request) > context.end - context.start) {
    return 'Длительность должна помещаться в рабочий день.';
  }
  if (!Object.hasOwn(FORMAT_LABELS, request.format)) return 'Укажите поддерживаемый формат встречи.';
  if (request.preferred_window && (
    request.preferred_window.length !== 2 || !request.preferred_window.every(isTime)
    || request.preferred_window[0] >= request.preferred_window[1]
  )) return 'Укажите корректные начало и конец желаемого окна.';
  if (request.format === 'online' && request.required_equipment?.length) {
    return 'Оборудование переговорной доступно для очного и гибридного форматов.';
  }
  return '';
}

function worksAt(person, start, end, format) {
  if (!person?.work_hours || person.mode === 'day_off' || (format === 'in_person' && person.mode === 'remote')) return false;
  const [first, last] = person.work_hours.map(timeToMinutes);
  if (start < first || end > last) return false;
  if (person.lunch_break && overlaps(start, end, ...person.lunch_break.map(timeToMinutes))) return false;
  return !person.blocks.some((block) => hitsSlot(start, end, block));
}

function occupied(context, id, start, end) {
  return context.schedule.some((meeting) => meeting.participants.includes(id) && hitsSlot(start, end, meeting))
    || context.people.get(id).blocks.some((slot) => hitsSlot(start, end, slot));
}

function slotWindows(context, request) {
  const [earliest, latest] = request.preferred_window?.map(timeToMinutes) || [context.start, context.end];
  const result = [];
  const length = duration(context, request);
  for (let start = context.start; start + length <= context.end; start += context.step) {
    if (start >= earliest && start + length <= latest) result.push([start, start + length]);
  }
  return result;
}

function candidates(context, request, mode, { allowMoves = false, roomId } = {}) {
  const required = [...new Set(request.required_participants)];
  const optional = [...new Set(request.optional_participants || [])].filter((id) => !required.includes(id));
  const equipment = request.required_equipment || [];
  const results = [];

  for (const [start, end] of slotWindows(context, request)) {
    if (!required.every((id) => worksAt(context.people.get(id), start, end, request.format))) continue;
    const overlapping = context.schedule.filter((meeting) => hitsSlot(start, end, meeting));
    const readyOptional = optional.filter((id) => worksAt(context.people.get(id), start, end, request.format));
    const requiredSeats = required.filter((id) => context.people.get(id).mode === 'office').length;
    const requiresRoom = request.format === 'in_person' || (request.format === 'hybrid' && (equipment.length || requiredSeats > 0));
    const locations = requiresRoom ? [...context.rooms.values()].filter((room) =>
      (roomId === undefined || room.id === roomId) && room.capacity >= requiredSeats
      && equipment.every((item) => room.equipment.includes(item))
      && !room.blocks.some((block) => hitsSlot(start, end, block))
    ) : [null];
    const participantConflicts = overlapping.filter((meeting) => meeting.participants.some((id) => required.includes(id)));

    for (const room of locations) {
      const blockers = overlapping.filter((meeting) => participantConflicts.includes(meeting) || (room && meeting.room_id === room.id));
      if (blockers.length && (!allowMoves || blockers.some((meeting) => meeting.priority <= request.priority))) continue;
      if (allowMoves && !blockers.length) continue;

      let seatsLeft = (room?.capacity || 0) - requiredSeats;
      const extra = readyOptional.filter((id) => {
        if (overlapping.some((meeting) => !blockers.includes(meeting) && meeting.participants.includes(id))) return false;
        if (room && context.people.get(id).mode === 'office') {
          if (!seatsLeft) return false;
          seatsLeft -= 1;
        }
        return true;
      });
      const adjacency = required.reduce((total, id) => total
        + Number(start > context.start && occupied(context, id, start - context.step, start))
        + Number(end < context.end && occupied(context, id, end, end + context.step)), 0);

      results.push({
        meeting: {
          id: request.meetingId || request.id, sourceRequest: request.sourceRequest || request.id,
          title: request.title, priority: request.priority, start: minutesToTime(start), end: minutesToTime(end),
          format: room ? request.format : 'online', room_id: room?.id || null, participants: [...required, ...extra], isNew: true,
        },
        blockers, score: extra.length * 15 + adjacency * (mode === 'compactness' ? 35 : 5),
        capacity: room?.capacity || 0,
      });
    }
  }
  return results.sort((a, b) => a.blockers.length - b.blockers.length || b.score - a.score
    || a.meeting.start.localeCompare(b.meeting.start) || a.capacity - b.capacity
    || (a.meeting.room_id || '').localeCompare(b.meeting.room_id || ''));
}

function sortRequests(context, requests, mode) {
  const ranks = new Map(requests.map((request) => {
    const participants = request.required_participants?.length || 0;
    const windows = requestError(context, request) ? 0 : new Set(candidates(context, request, mode).map((item) => item.meeting.start)).size;
    const { priority, duration_min: length } = request;
    const keys = {
      priority: [priority, windows, -length],
      max_count: [length, participants, priority],
      compactness: [windows, priority, -length],
      heavy_first: [-length, -participants, priority],
    };
    return [request.id, keys[mode]];
  }));
  return [...requests].sort((a, b) => {
    const first = ranks.get(a.id);
    const second = ranks.get(b.id);
    return first[0] - second[0] || first[1] - second[1] || first[2] - second[2] || a.id.localeCompare(b.id);
  });
}

function explainConflict(context, request) {
  const absent = request.required_participants.map((id) => context.people.get(id))
    .filter((person) => person.mode === 'day_off' || !person.work_hours);
  if (absent.length) return `Нет на смене: ${absent.map((person) => person.name).join(', ')}.`;
  const remote = request.format === 'in_person'
    ? request.required_participants.map((id) => context.people.get(id)).filter((person) => person.mode === 'remote') : [];
  if (remote.length) return `Для очной встречи недоступны удалённые участники: ${remote.map((person) => person.name).join(', ')}.`;
  const slots = slotWindows(context, request);
  if (!slots.length) return 'В желаемом окне нет места для всей длительности встречи.';
  const peopleFree = slots.some(([start, end]) => request.required_participants.every((id) =>
    worksAt(context.people.get(id), start, end, request.format) && !occupied(context, id, start, end)
  ));
  return peopleFree ? 'В общем свободном окне нет подходящей переговорной.' : 'У обязательных участников нет общего свободного окна.';
}

function metricsFor(context, schedule, report) {
  const slots = slotWindows(context, { duration_min: context.step });
  const placed = report.filter((item) => item.meeting);
  const important = report.filter(({ request }) => request.priority <= 2);
  const gaps = [...context.people.values()].reduce((total, person) => total + slots.filter(([start, end]) =>
    start > context.start && end < context.end && worksAt(person, start - context.step, end + context.step, 'online')
      && !occupied({ ...context, schedule }, person.id, start, end)
      && occupied({ ...context, schedule }, person.id, start - context.step, start)
      && occupied({ ...context, schedule }, person.id, end, end + context.step)
  ).length, 0);
  const busyRooms = [...context.rooms.values()].reduce((total, room) => total + slots.filter(([start, end]) =>
    room.blocks.some((slot) => hitsSlot(start, end, slot))
    || schedule.some((meeting) => meeting.room_id === room.id && hitsSlot(start, end, meeting))
  ).length, 0);
  return {
    placed: placed.length, total: report.length, importantPlaced: important.filter((item) => item.meeting).length,
    importantTotal: important.length, gaps, roomUtilization: slots.length && context.rooms.size
      ? Math.round(100 * busyRooms / (slots.length * context.rooms.size)) : 0,
  };
}

function evaluateRequest(context, request, mode) {
  const error = requestError(context, request);
  const meeting = error ? null : candidates(context, request, mode)[0]?.meeting || null;
  return {
    request, meeting, status: error ? 'invalid' : meeting ? 'scheduled' : 'conflict',
    reason: error || (meeting ? '' : explainConflict(context, request)),
  };
}

export function getMeetingRequestResult(input, request) {
  return evaluateRequest(contextFor(input), request, 'priority');
}

export function buildSchedulePlan(input, mode = 'priority') {
  const requestIds = new Set(input.requests.map((item) => item.id));
  const previous = input.meetings.filter((meeting) => requestIds.has(meeting.sourceRequest || meeting.id));
  const schedule = input.meetings.filter((meeting) => !requestIds.has(meeting.sourceRequest || meeting.id));
  const context = contextFor(input, schedule);
  const report = [];
  for (const request of sortRequests(context, input.requests, mode)) {
    const old = previous.find((meeting) => (meeting.sourceRequest || meeting.id) === request.id);
    const normalized = old ? { ...request, meetingId: old.id } : request;
    const result = evaluateRequest(context, normalized, mode);
    if (result.meeting) schedule.push(result.meeting);
    report.push(result);
  }
  return { mode, schedule, report, metrics: metricsFor(context, schedule, report) };
}

function recoverMovedMeetings(context, candidate, mode) {
  const { blockers, meeting } = candidate;
  const schedule = [...context.schedule.filter((entry) => !blockers.includes(entry)), meeting];
  const moved = [];
  for (const original of [...blockers].sort((a, b) => a.priority - b.priority || a.start.localeCompare(b.start))) {
    const initial = context.requests.get(original.sourceRequest || original.id);
    const window = initial?.preferred_window;
    const request = {
      ...original, required_participants: original.participants,
      duration_min: timeToMinutes(original.end) - timeToMinutes(original.start),
      preferred_window: window && original.start >= window[0] && original.end <= window[1] ? window : null,
      required_equipment: original.format === 'online' ? [] : initial?.required_equipment,
    };
    const alternatives = candidates({ ...context, schedule }, request, mode, { roomId: original.room_id });
    const closest = alternatives.sort((a, b) =>
      Math.abs(timeToMinutes(a.meeting.start) - timeToMinutes(original.start))
      - Math.abs(timeToMinutes(b.meeting.start) - timeToMinutes(original.start))
    )[0];
    if (!closest) return null;
    const movedMeeting = { ...original, start: closest.meeting.start, end: closest.meeting.end };
    schedule.push(movedMeeting);
    moved.push({ original, meeting: movedMeeting });
  }
  return moved;
}

export function placementKey(meeting) {
  return JSON.stringify([meeting.id, meeting.start, meeting.end, meeting.room_id, meeting.format, meeting.participants]);
}

export function findMeetingOptions(input, request, mode = 'priority', excludePlacement) {
  const sourceId = request.sourceRequest || request.id;
  const existing = input.meetings.find((meeting) => (meeting.sourceRequest || meeting.id) === sourceId);
  const target = existing ? { ...request, meetingId: existing.id } : request;
  const context = contextFor(input, input.meetings.filter((meeting) => (meeting.sourceRequest || meeting.id) !== sourceId));
  if (requestError(context, target)) return [];

  const options = [];
  const described = new Set(excludePlacement ? [placementKey(excludePlacement)] : []);
  const add = (candidate, change, moves = []) => {
    if (!candidate) return;
    const { meeting } = candidate;
    const id = placementKey(meeting);
    if (described.has(id)) return;
    described.add(id);
    options.push({
      id, meeting, moves, change,
      label: `${meeting.start}–${meeting.end} · ${context.rooms.get(meeting.room_id)?.name || 'Онлайн'}`,
      sublabel: change,
    });
  };

  const strict = candidates(context, target, mode);
  for (const candidate of strict) {
    add(candidate, 'Все условия соблюдены.');
    if (options.length >= 3) break;
  }
  if (strict.length || excludePlacement) return options;

  if (target.preferred_window) add(candidates(context, { ...target, preferred_window: null }, mode)[0], 'За пределами желаемого окна.');
  const formats = target.format === 'in_person' ? ['hybrid', 'online'] : target.format === 'hybrid' ? ['online'] : [];
  for (const format of formats) {
    const equipmentWaived = format === 'online' && target.required_equipment?.length;
    const changed = { ...target, format, required_equipment: equipmentWaived ? [] : target.required_equipment };
    const strictWindow = candidates(context, changed, mode)[0];
    const proposal = strictWindow || candidates(context, { ...changed, preferred_window: null }, mode)[0];
    if (!proposal) continue;
    add(proposal, `Сменить формат на «${FORMAT_LABELS[proposal.meeting.format]}».`
      + (equipmentWaived ? ' Без оборудования переговорной.' : '') + (!strictWindow && target.preferred_window ? ' Вне желаемого окна.' : ''));
  }

  if (options.length < 3) {
    for (const candidate of candidates(context, target, mode, { allowMoves: true })) {
      const moves = recoverMovedMeetings(context, candidate, mode);
      if (!moves) continue;
      add(candidate, `Перенести менее приоритетные встречи: ${moves.map(({ original, meeting }) => `«${original.title}» на ${meeting.start}–${meeting.end}`).join(', ')}.`, moves);
      break;
    }
  }

  if (options.length < 3 && target.required_participants.length > 1) {
    for (const id of target.required_participants) {
      const changed = {
        ...target,
        required_participants: target.required_participants.filter((person) => person !== id),
        optional_participants: target.optional_participants?.filter((person) => person !== id),
      };
      const strictWindow = candidates(context, changed, mode)[0];
      const proposal = strictWindow || candidates(context, { ...changed, preferred_window: null }, mode)[0];
      add(proposal, `Без обязательного участника: ${context.people.get(id).name}.`
        + (!strictWindow && target.preferred_window ? ' Вне желаемого окна.' : ''));
      if (options.length >= 3) break;
    }
  }
  return options;
}
