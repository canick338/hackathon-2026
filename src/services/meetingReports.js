import { deleteRecording, saveRecording } from './recordingStorage';

const STORAGE_KEY = 'forum-erp.meeting-reports.v1';

export const REPORT_STATUS_LABELS = {
  queued: 'В очереди',
  transcribing: 'Расшифровка',
  summarizing: 'Подготовка итогов',
  ready: 'Протокол готов',
  failed: 'Ошибка обработки',
};

const example = {
  summary: 'В примере команда согласовала порядок проверки интеграции. Сначала проверят основной сценарий и обработку ошибок на тестовом окружении, после чего оценят готовность к пилоту.',
  decisions: [
    'Проверить интеграцию на тестовом окружении перед пилотом.',
    'Включить в проверку повторную отправку запроса и тайм-ауты.',
  ],
  questions: ['Кто подтвердит окно запуска пилота после проверки?'],
  actions: [
    { id: 'checklist', title: 'Подготовить чек-лист проверки интеграции', priority: 2, assignee: '', due: '', segmentId: 's2' },
    { id: 'test-errors', title: 'Проверить повторные запросы и тайм-ауты', priority: 2, assignee: '', due: '', segmentId: 's3' },
  ],
  transcript: [
    { id: 's1', startSeconds: 0, endSeconds: 14, speaker: 'Участник 1', text: 'Давайте сначала проверим основной сценарий на тестовом окружении. К пилоту вернёмся после проверки.' },
    { id: 's2', startSeconds: 14, endSeconds: 29, speaker: 'Участник 2', text: 'Соберём чек-лист проверки интеграции. Добавим, какие данные нужны для успешного запроса.' },
    { id: 's3', startSeconds: 29, endSeconds: 47, speaker: 'Участник 1', text: 'Отдельно проверим повторную отправку и тайм-ауты. Окно пилота согласуем, когда будут результаты.' },
  ],
};

export function getMeetingReports() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function isMeetingAudio(file) {
  return Boolean(file && (file.type?.startsWith('audio/')
    || (!file.type?.startsWith('video/') && /\.(m4a|mp3|ogg|opus|wav|aac)$/i.test(file.name))));
}

export function isMeetingMedia(file) {
  return Boolean(file?.size > 0 && (isMeetingAudio(file)
    || file.type?.startsWith('video/') || /\.(mp4|webm|mov|mkv|m4v|avi)$/i.test(file.name)));
}

export function formatRecordingTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = String(Math.floor(total / 60) % 60).padStart(2, '0');
  const rest = String(total % 60).padStart(2, '0');
  return total >= 3600 ? `${Math.floor(total / 3600)}:${minutes}:${rest}` : `${minutes}:${rest}`;
}

export function getReportTaskId(meetingId, actionId) {
  return `report/${encodeURIComponent(meetingId)}/${encodeURIComponent(actionId)}`;
}

// Demo adapter. A future API starts a processing job and returns its report status,
// then supplies timestamped transcript segments and a structured summary.
export async function startMeetingReport(meeting, workdayDate, file) {
  if (file && !isMeetingMedia(file)) throw new Error('Выберите непустую аудио- или видеозапись.');
  const save = async () => {
    const storageId = file ? crypto.randomUUID() : null;
    if (file) await saveRecording(storageId, file);

    const reports = getMeetingReports();
    const previous = reports[meeting.id];
    const recordingHistory = previous?.recordingHistory || [];
    const replacedRecording = file && previous?.recording?.storageId ? previous.recording : null;
    const report = {
      meetingId: meeting.id,
      meeting,
      workdayDate,
      status: 'ready',
      isDemo: true,
      recording: file ? { name: file.name, size: file.size, type: file.type, storageId } : previous?.recording || null,
      recordingHistory: replacedRecording ? [replacedRecording, ...recordingHistory] : recordingHistory,
      updatedAt: new Date().toISOString(),
      ...example,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...reports, [meeting.id]: report }));
    } catch (error) {
      if (storageId) await deleteRecording(storageId).catch(() => {});
      throw error;
    }
    return report;
  };

  return navigator.locks ? navigator.locks.request(STORAGE_KEY, save) : save();
}
