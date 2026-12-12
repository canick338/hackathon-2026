import { PRIORITY_META } from './api';
import { formatRecordingTime, getReportTaskId } from './meetingReports';

const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ENTITIES[character]);
}

function table(headers, rows) {
  if (!rows.length) return '<p>Нет данных.</p>';
  const head = headers.map((header) => `<th scope="col">${escapeHtml(header)}</th>`).join('');
  const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('');
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

export function createMeetingReportHtml({ meeting, report, employees, tasks }) {
  const decisionsAndQuestions = [
    ...report.decisions.map((text) => ['Решение', text]),
    ...report.questions.map((text) => ['Открытый вопрос', text]),
  ];
  const actionRows = report.actions.map((action) => {
    const task = tasks.find((item) => item.id === getReportTaskId(meeting.id, action.id));
    const item = task || action;
    const owner = employees.find((employee) => employee.id === item.assignee);
    const segment = report.transcript.find((part) => part.id === action.segmentId);
    return [
      item.title,
      owner?.name || 'Не назначен',
      item.due || 'Без срока',
      PRIORITY_META[item.priority]?.label || '—',
      task ? (task.done ? 'Выполнена' : 'В задачах') : 'Поручение',
      segment ? formatRecordingTime(segment.startSeconds) : '—',
    ];
  });
  const participants = meeting.participants.map(
    (id) => employees.find((employee) => employee.id === id)?.name || id
  );
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Протокол встречи · ${escapeHtml(meeting.title)}</title>
<style>
body{font:15px/1.55 system-ui,sans-serif;color:#171717;margin:40px auto;max-width:920px;padding:0 20px}
h1,h2{line-height:1.2} h2{margin-top:28px} p{white-space:pre-wrap}
.meta{color:#535353}.demo{background:#fff5d6;border:1px solid #d9b347;padding:10px}
table{width:100%;border-collapse:collapse} td,th{border:1px solid #ccc;padding:8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
th{background:#eee} @media print{body{margin:0;padding:0} tr{break-inside:avoid}}
</style>
</head>
<body>
<p class="meta">ФОРУМ ERP · Протокол встречи</p>
<h1>${escapeHtml(meeting.title)}</h1>
<p class="meta">${escapeHtml(report.workdayDate)}${meeting.start ? ` · ${escapeHtml(meeting.start)}–${escapeHtml(meeting.end)}` : ''}<br>Участники · ${escapeHtml(participants.join(', ') || '—')}${report.recording?.name ? `<br>Файл записи · ${escapeHtml(report.recording.name)}` : ''}</p>
${report.isDemo ? '<p class="demo">Демонстрационный отчёт на тестовых данных.</p>' : ''}
<h2>Резюме</h2>
<p>${escapeHtml(report.summary)}</p>
<h2>Решения и открытые вопросы</h2>
${table(['Тип', 'Содержание'], decisionsAndQuestions)}
<h2>Поручения</h2>
${table(['Поручение', 'Ответственный', 'Срок', 'Приоритет', 'Состояние', 'Таймкод'], actionRows)}
</body>
</html>`;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadMeetingReport(context) {
  const file = new Blob([createMeetingReportHtml(context)], { type: 'text/html;charset=utf-8' });
  const title = context.meeting.title.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 90);
  downloadBlob(file, `Протокол — ${title || 'встреча'}.html`);
}
