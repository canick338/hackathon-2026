export const EXAMPLE_REQUESTS = {
  meeting_requests: [
    {
      id: 'IMPORT-1', title: 'Контроль готовности пилота', priority: 2, duration_min: 30,
      format: 'online', required_participants: ['E1', 'E2'],
      optional_participants: ['E5'], required_equipment: [], preferred_window: ['10:00', '13:00'],
    },
    {
      id: 'IMPORT-2', title: 'Обсуждение макетов', priority: 3, duration_min: 60,
      format: 'hybrid', required_participants: ['E3', 'E6'],
      optional_participants: [], required_equipment: ['screen'], preferred_window: null,
    },
  ],
};

const FORMATS = ['online', 'in_person', 'hybrid'];
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function parsePlannerDocument(text) {
  if (new Blob([text]).size > 1024 * 1024) throw new Error('Максимальный размер JSON — 1 МБ.');
  const clean = text.replace(/^\uFEFF/, '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  for (const candidate of [clean, clean.replace(/\\(?:\r?\n)/g, '\n').replace(/^(\s*)(?:&#x20;|&#32;|&nbsp;)\s*/gim, '$1')]) {
    try { return JSON.parse(candidate); } catch { /* Try the plain chat export. */ }
  }
  throw new Error('Некорректный JSON. Проверьте кавычки, запятые и закрывающие скобки.');
}

export async function readPlannerJson(file, input) {
  if (file.size > 1024 * 1024) throw new Error('Максимальный размер JSON — 1 МБ.');
  return readPlannerRequests(parsePlannerDocument(await file.text()), input);
}

export function readPlannerRequests(document, input) {
  const requests = Array.isArray(document) ? document : document?.meeting_requests ?? document?.requests;
  if (!Array.isArray(requests) || !requests.length || requests.length > 100) {
    throw new Error('В файле должен быть массив из 1–100 заявок или поле meeting_requests.');
  }
  const employeeIds = new Set(input.employees.map((employee) => employee.id));
  const equipment = new Set(input.rooms.flatMap((room) => room.equipment));
  return requests.map((value, index) => {
    const error = (text) => { throw new Error(`Заявка №${index + 1}: ${text}`); };
    if (!value || typeof value !== 'object' || Array.isArray(value)) return error('требуется объект.');
    if (typeof value.id !== 'string' || !/^[A-Za-z0-9_.-]{1,100}$/.test(value.id)) return error('нужен корректный ID.');
    if (typeof value.title !== 'string' || !value.title.trim() || value.title.length > 500) return error('проверьте название.');
    if (!Number.isInteger(value.priority) || value.priority < 1 || value.priority > 4) return error('приоритет должен быть от 1 до 4.');
    if (!Number.isInteger(value.duration_min) || value.duration_min <= 0 || value.duration_min > 600) return error('длительность должна быть от 1 до 600 минут.');
    if (!FORMATS.includes(value.format)) return error('укажите online, in_person или hybrid.');
    const required = value.required_participants;
    const optional = value.optional_participants ?? [];
    const needs = value.required_equipment ?? [];
    if (!Array.isArray(required) || !required.length || !Array.isArray(optional) || [...required, ...optional].some((id) => !employeeIds.has(id))) {
      return error('укажите существующих обязательных и необязательных участников.');
    }
    if (!Array.isArray(needs) || needs.some((item) => !equipment.has(item)) || (value.format === 'online' && needs.length > 0)) {
      return error('проверьте оборудование и формат встречи.');
    }
    const window = value.preferred_window ?? null;
    if (window !== null && (!Array.isArray(window) || window.length !== 2 || !window.every((time) => typeof time === 'string' && TIME.test(time)) || window[0] >= window[1])) {
      return error('укажите окно ["HH:MM", "HH:MM"] или null.');
    }
    return {
      id: value.id, title: value.title, priority: value.priority, duration_min: value.duration_min,
      format: value.format, required_participants: required, optional_participants: optional,
      required_equipment: needs, preferred_window: window,
    };
  });
}

export function readPlannerScenario(document) {
  if (!document || !['workday', 'employees', 'rooms', 'existing_meetings'].every((key) => Object.hasOwn(document, key))) {
    throw new Error('Для расчёта сценария нужны workday, employees, rooms, existing_meetings и meeting_requests.');
  }
  const { workday, employees, rooms, existing_meetings: meetings } = document;
  const step = workday?.slot_minutes ?? workday?.slot_min;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(workday?.date || '') || !TIME.test(workday.start) || !TIME.test(workday.end)
    || workday.start >= workday.end || !Number.isInteger(step) || step < 5 || step > 120) {
    throw new Error('Проверьте дату, рабочее окно и шаг сетки (5–120 минут).');
  }
  const validInterval = (value) => Array.isArray(value) && value.length === 2
    && value.every((time) => typeof time === 'string' && TIME.test(time)) && value[0] < value[1];
  const validBlocks = (items) => items == null || Array.isArray(items) && items.every((item) => validInterval([item?.start, item?.end]));
  const validEntries = (items, max, check) => Array.isArray(items) && items.length <= max
    && items.every((item) => item && typeof item.id === 'string' && item.id && check(item))
    && new Set(items.map((item) => item.id)).size === items.length;
  if (!validEntries(employees, 100, (item) => typeof item.name === 'string'
    && ['office', 'remote', 'day_off'].includes(item.mode)
    && (item.mode === 'day_off' || validInterval(item.work_hours))
    && (!item.lunch_break?.length || validInterval(item.lunch_break)) && validBlocks(item.busy_slots))) {
    throw new Error('Проверьте сотрудников, режимы работы, обеды и занятые интервалы.');
  }
  if (!validEntries(rooms, 50, (item) => typeof item.name === 'string' && Number.isInteger(item.capacity) && item.capacity > 0
    && Array.isArray(item.equipment) && item.equipment.every((value) => typeof value === 'string') && validBlocks(item.busy_slots))) {
    throw new Error('Проверьте вместимость, оборудование и занятость переговорных.');
  }
  if (!validEntries(meetings, 250, (item) => typeof item.title === 'string' && validInterval([item.start, item.end])
    && Number.isInteger(item.priority) && item.priority >= 1 && item.priority <= 4 && FORMATS.includes(item.format)
    && (item.room_id == null || rooms.some((room) => room.id === item.room_id))
    && Array.isArray(item.participants) && item.participants.every((id) => employees.some((person) => person.id === id)))) {
    throw new Error('Проверьте время, участников, формат и переговорные существующих встреч.');
  }
  const requests = readPlannerRequests(document, { employees, rooms });
  if (new Set(requests.map((item) => item.id)).size !== requests.length || requests.some((item) => meetings.some((meeting) => meeting.id === item.id))) {
    throw new Error('ID существующих встреч и заявок должны быть уникальными.');
  }
  return {
    workday: { ...workday, slot_minutes: step },
    employees: employees.map((item) => ({
      ...item, work_hours: item.work_hours?.length ? item.work_hours : null,
      lunch_break: item.lunch_break?.length ? item.lunch_break : null,
    })),
    rooms, meetings, requests,
  };
}

function signature(request) {
  return JSON.stringify([
    request.title, request.priority, request.duration_min, request.format, request.required_participants,
    request.optional_participants || [], request.required_equipment || [], request.preferred_window ?? null,
  ]);
}

export function mergeImportedRequests(existing, incoming) {
  const known = new Map(existing.map((item) => [item.id, item]));
  const added = [];
  for (const item of incoming) {
    const previous = known.get(item.id);
    if (!previous) {
      known.set(item.id, item);
      added.push(item);
    } else if (signature(previous) !== signature(item)) {
      throw new Error(`Заявка ${item.id} уже существует с другими условиями.`);
    }
  }
  return { requests: [...added, ...existing], added: added.length, skipped: incoming.length - added.length };
}
