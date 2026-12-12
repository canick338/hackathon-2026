import scheduleData from '../data/schedule_data.json';
import { buildSchedulePlan } from './planner';
import { timeToMinutes } from './scheduleTime';

export { minutesToTime, timeToMinutes } from './scheduleTime';

const API_BASE_URL = 'http://localhost:8000';

export const HOURLY_RATES = {
  E1: 3500, // Тимлид
  E7: 3000, // PM / Заказчик
  E2: 2800, // Backend
  E3: 2800, // Frontend
  E5: 2800, // DevOps
  E4: 2400, // Аналитик
  E6: 2400, // Дизайнер
  E8: 2400, // QA-инженер
};

export const PRIORITY_META = {
  1: { label: 'P1', name: 'Критический', color: '#EF4444', badgeBg: 'bg-red-500/15 text-red-400 border-red-500/30' },
  2: { label: 'P2', name: 'Высокий', color: '#F59E0B', badgeBg: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  3: { label: 'P3', name: 'Средний', color: '#3B82F6', badgeBg: 'bg-blue-500/15 text-blue-400 border-blue-500/30' },
  4: { label: 'P4', name: 'Низкий', color: '#6B7280', badgeBg: 'bg-neutral-500/20 text-neutral-300 border-neutral-500/30' },
};

export const FORMAT_LABELS = {
  in_person: 'Очно',
  hybrid: 'Гибрид',
  online: 'Онлайн',
};

export function calculateMeetingCost(participants = [], start, end) {
  const durationHours = Math.max(0.5, (timeToMinutes(end) - timeToMinutes(start)) / 60);
  const sumRates = participants.reduce((acc, id) => acc + (HOURLY_RATES[id] || 2400), 0);
  return Math.round(sumRates * durationHours);
}

export function formatRub(amount) {
  return `${new Intl.NumberFormat('ru-RU').format(amount)} ₽`;
}

export function computeKpis(meetings, employees, rooms, conflicts, totalRequests = scheduleData.meeting_requests.length) {
  const budgetRub = meetings.reduce(
    (sum, m) => sum + calculateMeetingCost(m.participants, m.start, m.end),
    0
  );

  // Total room capacity in slots across workday (09:00-19:00 = 10h = 600 min per room)
  const totalRoomMinutes = rooms.length * 600;
  const bookedRoomMinutes = meetings
    .filter((m) => m.room_id)
    .reduce((sum, m) => sum + (timeToMinutes(m.end) - timeToMinutes(m.start)), 0);
  const roomUtilization = totalRoomMinutes
    ? Math.round((bookedRoomMinutes / totalRoomMinutes) * 100)
    : 0;

  // Focus Time across active (non-day_off) employees
  const activeEmployees = employees.filter((e) => e.mode !== 'day_off' && e.work_hours);
  const totalWorkMinutes = activeEmployees.reduce((sum, e) => {
    const workSpan = timeToMinutes(e.work_hours[1]) - timeToMinutes(e.work_hours[0]);
    const lunchSpan = e.lunch_break
      ? timeToMinutes(e.lunch_break[1]) - timeToMinutes(e.lunch_break[0])
      : 0;
    return sum + Math.max(0, workSpan - lunchSpan);
  }, 0);

  const busyMeetingMinutes = activeEmployees.reduce((sum, e) => {
    const externalBusy = (e.busy_slots || [])
      .filter((s) => s.meeting_id.startsWith('EXT-'))
      .reduce((acc, s) => acc + (timeToMinutes(s.end) - timeToMinutes(s.start)), 0);
    const assignedMeetings = meetings
      .filter((m) => m.participants.includes(e.id))
      .reduce((acc, m) => acc + (timeToMinutes(m.end) - timeToMinutes(m.start)), 0);
    return sum + externalBusy + assignedMeetings;
  }, 0);

  const focusTimePct = totalWorkMinutes
    ? Math.max(0, Math.round(((totalWorkMinutes - busyMeetingMinutes) / totalWorkMinutes) * 100))
    : 0;

  const unresolvedConflicts = conflicts.filter((c) => !c.resolved).length;
  return {
    budgetRub,
    roomUtilization,
    focusTimePct,
    unresolvedConflicts,
    totalRequests,
  };
}

export function getSchedule() {
  const { workday, employees, rooms, existing_meetings, meeting_requests } = scheduleData;
  const managedMeetingIds = existing_meetings.map((meeting) => meeting.id);
  const initialPlan = buildSchedulePlan({
    workday, employees, rooms, managedMeetingIds, meetings: existing_meetings, requests: meeting_requests,
  });
  return { workday, employees, rooms, meetings: initialPlan.schedule, requests: meeting_requests, managedMeetingIds };
}

/**
 * // TODO: [BACKEND] POST /api/parse (DeepSeek JSON)
 */
export function parseAiRequest(userText) {
  void API_BASE_URL;
  const cleanTitle = userText && userText.trim().length > 0
    ? userText.trim()
    : 'Инцидент: деградация шлюза авторизации';

  return {
    id: `AI-${crypto.randomUUID()}`,
    title: cleanTitle,
    priority: 1,
    duration_min: 30,
    format: 'online',
    required_participants: ['E1', 'E2', 'E5'],
    ai_comment: 'Параметры текстовой заявки взяты из демо-сценария',
  };
}
