import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList, Video, X } from 'lucide-react';
import { analyzeMeeting } from '../services/analytics';
import { formatRub, FORMAT_LABELS, HOURLY_RATES, PRIORITY_META } from '../services/api';
import { MeetingReport } from './MeetingReport';

export function PriorityBadge({ priority }) {
  const meta = PRIORITY_META[priority];
  return (
    <span className={`inline-flex shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-medium ${meta?.badgeBg || 'border-[#414145] text-[#A1A1A6]'}`}>
      {meta ? `${meta.label} · ${meta.name}` : 'Без приоритета'}
    </span>
  );
}

export function MeetingDetails({ meeting, meetings, employees, rooms, request, tasks, initialView, report, isArchived, onOpenRoom, onStartReport, onRetryReport, onAddReportTask, onClose }) {
  const [view, setView] = useState(isArchived ? 'report' : initialView);
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const summary = analyzeMeeting(meeting, meetings, employees, rooms, request);
  const room = rooms.find((item) => item.id === meeting.room_id);
  const metrics = [
    ['Длительность', `${summary.duration} мин`],
    ['Участники', summary.participantCount],
    ['Время команды', `${summary.personMinutes} чел.-мин`],
    ['Стоимость слота', summary.cost == null ? '—' : formatRub(summary.cost)],
  ];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="meeting-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border border-[#38383C] bg-[#1A1A1A] text-[#F5F5F5] backdrop:bg-black/65"
    >
      <div className="space-y-4 p-4 sm:p-5">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              {!meeting.isExternal && <PriorityBadge priority={meeting.priority} />}
              <span className="font-mono-tabular text-[11px] text-[#A1A1A6]">{meeting.id}</span>
            </div>
            <h2 id="meeting-dialog-title" className="break-words text-base font-semibold">{meeting.title}</h2>
            <p className="mt-1 text-xs text-[#A1A1A6]">
              {isArchived && report?.workdayDate && <>{new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC' }).format(new Date(report.workdayDate))} · </>}
              {meeting.start && `${meeting.start}–${meeting.end} · `}{FORMAT_LABELS[meeting.format]}{room ? ` · ${room.name}` : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} autoFocus aria-label="Закрыть детали встречи" className="rounded-lg p-1.5 text-[#A1A1A6] hover:bg-[#2C2C2C] hover:text-white cursor-pointer">
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        {!meeting.isExternal && !isArchived && (
          <div role="group" aria-label="Раздел карточки встречи" className="flex flex-wrap gap-1 rounded-lg border border-[#303030] bg-[#181818] p-1 text-xs">
            {[
              ['overview', 'Обзор'],
              ['report', 'Запись и протокол'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => setView(id)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 cursor-pointer ${view === id ? 'bg-[#303030] text-white' : 'text-[#A1A1A6] hover:bg-[#252525] hover:text-white'}`}
              >
                {id === 'report' && <ClipboardList className="size-3.5" aria-hidden="true" />}
                {label}
                {id === 'report' && report?.status === 'ready' && <span className="size-1.5 rounded-full bg-emerald-400" aria-label="Готов" />}
              </button>
            ))}
            <button
              type="button"
              onClick={onOpenRoom}
              className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-2 font-semibold text-[#121212] hover:bg-[#E5E5E7] cursor-pointer"
            >
              <Video className="size-3.5" aria-hidden="true" />
              Комната встречи
            </button>
          </div>
        )}

        {!meeting.isExternal && (
          <div hidden={view !== 'report'}>
            <MeetingReport
              meeting={meeting}
              report={report}
              tasks={tasks}
              employees={employees}
              onStart={onStartReport}
              onRetry={onRetryReport}
              onAddTask={onAddReportTask}
            />
          </div>
        )}

        <div hidden={view === 'report'} className="space-y-4">
          <section aria-labelledby="meeting-summary-title" className="space-y-2.5">
            <h3 id="meeting-summary-title" className="text-sm font-semibold">Первичная аналитика</h3>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {metrics.map(([label, value]) => (
                <div key={label} className="rounded-lg border border-[#303030] bg-[#222222] p-2.5">
                  <dt className="text-[11px] text-[#A1A1A6]">{label}</dt>
                  <dd className="mt-1 text-sm font-medium tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>

            <div className="rounded-lg border border-[#303030] bg-[#222222] p-3 text-xs">
              {summary.warnings.length > 0 ? (
                <>
                  <p className="flex items-center gap-2 font-medium text-amber-400">
                    <AlertTriangle className="size-4" aria-hidden="true" />
                    Требует внимания · {summary.warnings.length}
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-[#D1D1D6]">
                    {summary.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                  </ul>
                </>
              ) : (
                <p className="flex items-center gap-2 text-[#D1D1D6]">
                  <CheckCircle2 className="size-4 text-emerald-400" aria-hidden="true" />
                  По данным расписания пересечений и ограничений нет
                </p>
              )}
            </div>
          </section>

          <section className="rounded-lg border border-[#303030] bg-[#222222] p-3 text-xs">
            <h3 className="mb-2 font-medium text-[#A1A1A6]">Участники и ставки ФОТ</h3>
            <ul className="space-y-1.5">
              {meeting.participants.map((id) => {
                const person = employees.find((item) => item.id === id);
                return (
                  <li key={id} className="flex justify-between gap-3 text-[#D1D1D6]">
                    <span>{person ? `${person.name} · ${person.role}` : id}</span>
                    <span className="shrink-0 tabular-nums text-[#A1A1A6]">{formatRub(HOURLY_RATES[id] || 2400)}/ч</span>
                  </li>
                );
              })}
            </ul>
          </section>

          {tasks.length > 0 && (
            <section className="rounded-lg border border-[#303030] bg-[#222222] p-3 text-xs">
              <h3 className="mb-2 font-medium text-[#A1A1A6]">Задачи по встрече</h3>
              <ul className="space-y-2">
                {tasks.map((task) => (
                  <li key={task.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <PriorityBadge priority={task.priority} />
                    <span className={task.done ? 'line-through text-[#A1A1A6]' : 'text-[#D1D1D6]'}>{task.title}</span>
                    {task.done && <span className="text-[#A1A1A6]">Выполнена</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </dialog>
  );
}
