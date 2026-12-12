import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, ClipboardList, Download, FileVideo, Upload } from 'lucide-react';
import { PRIORITY_META } from '../services/api';
import { formatRecordingTime, getReportTaskId, isMeetingAudio, isMeetingMedia, REPORT_STATUS_LABELS } from '../services/meetingReports';

import { SERVER_MODE } from '../services/serverApi';
import { getRecording } from '../services/recordingStorage';
import { downloadBlob, downloadMeetingReport } from '../services/reportExport';

const panel = 'rounded-xl border border-[#303030] bg-[#222222] p-3.5 sm:p-4';
const field = 'w-full rounded-lg border border-[#414145] bg-[#181818] px-2.5 py-2 text-sm text-[#F5F5F5] scheme-dark focus-visible:outline focus-visible:outline-white/60';
const primaryButton = 'rounded-full bg-white px-3.5 py-2 text-xs font-semibold text-[#121212] hover:bg-[#E5E5E7] disabled:opacity-60 cursor-pointer';
const secondaryButton = 'rounded-full border border-[#45454A] px-3.5 py-2 text-xs font-medium text-[#F5F5F5] hover:bg-[#303030] disabled:opacity-60 cursor-pointer';

function OutcomesTable({ decisions, questions }) {
  const rows = [
    ...decisions.map((text) => ['Решение', text]),
    ...questions.map((text) => ['Открытый вопрос', text]),
  ];
  if (!rows.length) return <p className="text-sm text-[#A1A1A6]">Решений и открытых вопросов в протоколе нет.</p>;

  return (
    <table className="w-full text-left text-xs">
      <thead>
        <tr className="border-b border-[#414145] text-[#A1A1A6]">
          <th scope="col" className="px-2 py-2 font-medium">Тип</th>
          <th scope="col" className="px-2 py-2 font-medium">Содержание</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-[#383838] text-[#D1D1D6]">
        {rows.map(([type, text], index) => (
          <tr key={index}>
            <td className="px-2 py-2 align-top font-medium">{type}</td>
            <td className="break-words px-2 py-2 leading-relaxed">{text}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ReportTaskForm({ action, participants, onAdd, onCancel }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const title = values.title.trim();
    if (!title) {
      setError('Введите название задачи.');
      return;
    }

    setError('');
    setSaving(true);
    try {
      await onAdd({ ...values, title, priority: Number(values.priority) });
    } catch {
      setError('Не удалось сохранить задачу. Попробуйте ещё раз.');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2 rounded-lg border border-[#414145] bg-[#1C1C1C] p-3">
      <fieldset disabled={saving} className="space-y-2.5">
        <label className="block space-y-1 text-xs text-[#A1A1A6]">
          <span>Название задачи</span>
          <input name="title" defaultValue={action.title} required maxLength={140} className={field} autoFocus />
        </label>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <label className="col-span-2 block space-y-1 text-xs text-[#A1A1A6] sm:col-span-1">
            <span>Ответственный</span>
            <select name="assignee" defaultValue={participants.some((person) => person.id === action.assignee) ? action.assignee : ''} className={field}>
              <option value="">Не назначен</option>
              {participants.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
          <label className="block space-y-1 text-xs text-[#A1A1A6]">
            <span>Срок</span>
            <input name="due" type="date" defaultValue={action.due} className={field} />
          </label>
          <label className="block space-y-1 text-xs text-[#A1A1A6]">
            <span>Приоритет</span>
            <select name="priority" defaultValue={action.priority || 3} className={field}>
              {Object.entries(PRIORITY_META).map(([id, meta]) => <option key={id} value={id}>{meta.label} · {meta.name}</option>)}
            </select>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={primaryButton}>{saving ? 'Сохраняем…' : 'Добавить в задачи'}</button>
          <button type="button" onClick={onCancel} className={secondaryButton}>Отмена</button>
        </div>
      </fieldset>
      {error && <p className="text-xs text-red-400" role="alert">{error}</p>}
    </form>
  );
}

export function MeetingReport({ meeting, report, tasks, employees, onStart, onRetry, onAddTask }) {
  const [recording, setRecording] = useState(null);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState(false);
  const [videoUnavailable, setVideoUnavailable] = useState(false);
  const storedId = report?.recording?.storageId;
  const storedUrl = report?.recording?.url;
  const isAudio = isMeetingAudio(recording || report?.recording);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editingAction, setEditingAction] = useState(null);
  const transcriptRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    let url;
    setPreview(null);
    setPreviewError(false);
    setVideoUnavailable(false);
    if (!recording && storedUrl) {
      setPreview(storedUrl);
    } else if (recording || storedId) {
      const source = recording ? Promise.resolve(recording) : getRecording(storedId);
      source.then((file) => {
        if (cancelled) return;
        if (!file) {
          setVideoUnavailable(true);
          return;
        }
        url = URL.createObjectURL(file);
        setPreview(url);
      }).catch(() => {
        if (!cancelled) setVideoUnavailable(true);
      });
    }
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [recording, storedId, storedUrl]);

  const participants = employees.filter((person) => meeting.participants.includes(person.id));
  const ready = report?.status === 'ready';
  const active = report && ['queued', 'transcribing', 'summarizing'].includes(report.status);

  function handleFile(event) {
    const selected = event.currentTarget.files[0];
    event.currentTarget.value = '';
    if (!selected) return;
    if (!isMeetingMedia(selected)) {
      setError('Выберите непустой аудио- или видеофайл, например M4A, MP3, MP4 или WebM.');
      return;
    }
    setPreviewError(false);
    setError('');
    setRecording(selected);
  }

  async function handleStart(file = null) {
    setError('');
    setBusy(true);
    try {
      await onStart(file);
      setRecording(null);
    } catch (uploadError) {
      setError(uploadError.message || 'Не удалось сохранить запись.');
    } finally {
      setBusy(false);
    }
  }

  async function downloadRecording(recordingInfo) {
    try {
      if (recordingInfo.url) {
        const link = document.createElement('a');
        link.href = `${recordingInfo.url}?download=true`;
        link.download = recordingInfo.name;
        link.click();
        return;
      }
      const file = await getRecording(recordingInfo.storageId);
      if (!file) throw new Error('Missing local recording');
      setError('');
      downloadBlob(file, recordingInfo.name);
    } catch {
      setError('Запись недоступна в хранилище этого браузера.');
    }
  }

  function openSegment(id) {
    const transcript = transcriptRef.current;
    if (!transcript) return;
    transcript.open = true;
    const segment = Array.from(transcript.querySelectorAll('[data-segment]')).find((element) => element.dataset.segment === id);
    segment?.focus();
  }

  return (
    <section className="space-y-3.5" aria-labelledby="meeting-recording-title">
      <div className={panel}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 id="meeting-recording-title" className="flex items-center gap-2 text-sm font-semibold">
            <FileVideo className="size-4 text-[#A1A1A6]" aria-hidden="true" />
            Запись встречи
          </h3>
          <span role="status" className={`rounded-md border px-2 py-1 text-[11px] ${ready ? 'border-emerald-500/25 text-emerald-400' : 'border-[#45454A] text-[#D1D1D6]'}`}>
            {busy ? 'Сохраняем…' : REPORT_STATUS_LABELS[report?.status] || 'Без протокола'}
          </span>
        </div>

        <div className="space-y-3 rounded-lg border border-dashed border-[#45454A] bg-[#1C1C1C] p-3">
          <div className="space-y-1">
            {recording ? (
              <p className="break-all text-sm text-[#F5F5F5]">{recording.name}</p>
            ) : report?.recording ? (
              <>
                <p className="break-all text-sm text-[#F5F5F5]">{report.recording.name}</p>
                {(!storedId || videoUnavailable) && (
                  <p className="text-xs text-[#A1A1A6]">Для просмотра записи выберите исходный файл снова.</p>
                )}
              </>
            ) : <p className="text-sm text-[#D1D1D6]">Выберите аудио- или видеофайл после созвона.</p>}
            <p className="text-xs text-[#A1A1A6]">{SERVER_MODE ? 'Запись хранится на сервере. Обработка продолжается после закрытия карточки.' : 'Запись сохраняется в этом браузере. Демо-протокол использует тестовую расшифровку.'}</p>
          </div>
          {preview && !previewError && (isAudio ? (
            <audio key={preview} src={preview} controls preload="metadata" onError={() => setPreviewError(true)} className="w-full" aria-label="Прослушать голосовую запись" />
          ) : (
            <video key={preview} src={preview} controls playsInline preload="metadata" onError={() => setPreviewError(true)} className="max-h-56 w-full rounded-lg bg-black" aria-label="Предпросмотр записи встречи" />
          ))}
          {previewError && <p className="text-xs text-amber-400">Браузер не воспроизводит этот формат записи.</p>}
          <input ref={fileInputRef} type="file" accept="audio/*,video/*,.m4a,.mp3,.ogg,.wav,.mp4,.webm,.mov,.mkv,.m4v,.avi" onChange={handleFile} className="hidden" />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || active} onClick={() => fileInputRef.current?.click()} className={`inline-flex items-center gap-1.5 ${secondaryButton}`}>
              <Upload className="size-3.5" aria-hidden="true" /> {recording ? 'Выбрать другой файл' : 'Выбрать аудио или видео'}
            </button>
            {storedId && !videoUnavailable && (
              <button type="button" onClick={() => downloadRecording(report.recording)} className={`inline-flex items-center gap-1.5 ${secondaryButton}`}>
                <Download className="size-3.5" aria-hidden="true" /> Скачать запись
              </button>
            )}
            {(recording || !SERVER_MODE && !ready) && (
              <button type="button" disabled={busy || active} onClick={() => handleStart(recording)} className={primaryButton}>
                {SERVER_MODE ? 'Загрузить и обработать' : recording ? 'Сформировать демо-протокол' : 'Показать демо-протокол'}
              </button>
            )}
          </div>
        </div>
        {report?.recordingHistory?.length > 0 && (
          <details className="mt-3 text-xs text-[#D1D1D6]">
            <summary className="cursor-pointer">Предыдущие записи · {report.recordingHistory.length}</summary>
            <ul className="mt-2 space-y-1">
              {report.recordingHistory.map((item) => (
                <li key={item.storageId}>
                  <button type="button" onClick={() => downloadRecording(item)} className="max-w-full break-all text-left underline underline-offset-2 hover:text-white cursor-pointer">
                    {item.name}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        {report?.status === 'failed' && (
          <div className="mt-2 space-y-2">
            <p className="text-xs text-red-400" role="alert">{report.error || 'Обработка не завершилась.'}</p>
            {onRetry && <button type="button" className={secondaryButton} disabled={busy} onClick={async () => {
              setBusy(true);
              setError('');
              try { await onRetry(report.jobId); } catch (retryError) { setError(retryError.message); } finally { setBusy(false); }
            }}>Повторить обработку</button>}
          </div>
        )}
        {error && <p className="mt-2 text-xs text-red-400" role="alert">{error}</p>}
      </div>

      {ready && (
        <>
          <section className={`${panel} space-y-3.5`} aria-labelledby="meeting-report-result">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 id="meeting-report-result" className="flex items-center gap-2 text-sm font-semibold">
                  <ClipboardList className="size-4 text-[#A1A1A6]" aria-hidden="true" /> Итоги встречи
                </h3>
                {report.isDemo && <p className="mt-1 text-xs font-medium text-amber-400">Демо-данные · пример обсуждения интеграции</p>}
              </div>
              <button
                type="button"
                onClick={() => downloadMeetingReport({ meeting, report, employees, tasks })}
                className={`inline-flex items-center gap-1.5 ${secondaryButton}`}
              >
                <Download className="size-3.5" aria-hidden="true" /> Скачать отчёт (HTML)
              </button>
            </div>
            <p className="text-sm leading-relaxed text-[#D1D1D6]">{report.summary}</p>
            <OutcomesTable decisions={report.decisions} questions={report.questions} />
          </section>

          <section className={`${panel} space-y-2.5`} aria-labelledby="meeting-report-actions">
            <h3 id="meeting-report-actions" className="text-sm font-semibold">Поручения</h3>
            {report.actions.length === 0 && <p className="text-sm text-[#A1A1A6]">Поручений в протоколе нет.</p>}
            {report.actions.map((action) => {
              const segment = report.transcript.find((item) => item.id === action.segmentId);
              const imported = tasks.some((task) => task.id === getReportTaskId(meeting.id, action.id));
              return (
                <div key={action.id} className="space-y-2.5 border-t border-[#383838] pt-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="break-words text-sm text-[#F5F5F5]">{action.title}</p>
                      {segment && (
                        <button type="button" onClick={() => openSegment(segment.id)} className="mt-0.5 text-xs text-[#A1A1A6] underline underline-offset-2 hover:text-white cursor-pointer">
                          В расшифровке · {formatRecordingTime(segment.startSeconds)}
                        </button>
                      )}
                    </div>
                    {imported ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400"><CheckCircle2 className="size-4" aria-hidden="true" /> В задачах</span>
                    ) : editingAction !== action.id && (
                      <button type="button" onClick={() => setEditingAction(action.id)} className={secondaryButton} aria-label={`В задачи: ${action.title}`}>В задачи</button>
                    )}
                  </div>
                  {!imported && editingAction === action.id && (
                    <ReportTaskForm
                      action={action}
                      participants={participants}
                      onCancel={() => setEditingAction(null)}
                      onAdd={async (task) => {
                        await onAddTask(action.id, task);
                        setEditingAction(null);
                      }}
                    />
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}

      {(ready || report?.transcript?.length > 0) && (
          <details ref={transcriptRef} className="group rounded-xl border border-[#303030] bg-[#222222]">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3.5 text-sm font-semibold sm:p-4 [&::-webkit-details-marker]:hidden">
              <span>Расшифровка <span className="ml-1 text-xs font-normal text-[#A1A1A6]">· {report.transcript.length} фрагм.</span></span>
              <ChevronDown className="size-4 text-[#A1A1A6] transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            {report.transcript.length === 0 && <p className="px-4 pb-4 text-sm text-[#A1A1A6]">В записи нет распознанной речи.</p>}
            <ol className="divide-y divide-[#333333] border-t border-[#333333]">
              {report.transcript.map((segment) => (
                <li key={segment.id} data-segment={segment.id} tabIndex={-1} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 px-3.5 py-2.5 focus:bg-[#303030] focus:outline-none sm:px-4">
                  <span className="pt-0.5 font-mono-tabular text-xs text-[#A1A1A6]">{formatRecordingTime(segment.startSeconds)}</span>
                  <div className="min-w-0">
                    {segment.speaker && <p className="mb-0.5 text-xs font-medium text-[#F5F5F5]">{segment.speaker}</p>}
                    <p className="break-words text-sm leading-relaxed text-[#D1D1D6]">{segment.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </details>
      )}
    </section>
  );
}
