import React, { useState } from 'react';
import { ClipboardList, FileVideo, Upload, Video } from 'lucide-react';
import { FORMAT_LABELS } from '../services/api';
import { REPORT_STATUS_LABELS } from '../services/meetingReports';

const dateFormat = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC' });

export function RecordingsView({ workday, meetings, reports, onOpenMeeting, onOpenRoom, onCreateMeeting, unscheduledRooms = [] }) {
  const [setupOpen, setSetupOpen] = useState(false);
  const [selection, setSelection] = useState('');
  const [title, setTitle] = useState('');
  const [onlyReports, setOnlyReports] = useState(false);

  function prepareMeeting(event) {
    event.preventDefault();
    const scheduled = meetings.find((meeting) => meeting.id === selection);
    if (scheduled) onOpenRoom(scheduled);
    else if (title.trim()) onCreateMeeting(title.trim());
  }

  const availableRooms = [...meetings, ...unscheduledRooms];
  const availableIds = new Set(availableRooms.map((meeting) => meeting.id));
  const entries = [
    ...availableRooms.map((meeting) => ({ meeting, date: meeting.date || workday.date, report: reports[meeting.id] })),
    ...Object.values(reports)
      .filter((report) => report.meeting && !availableIds.has(report.meetingId))
      .map((report) => ({ meeting: report.meeting, date: report.workdayDate, report })),
  ].filter(({ report }) => !onlyReports || report?.status === 'ready').sort((a, b) =>
    Number(Boolean(b.report)) - Number(Boolean(a.report))
    || b.date.localeCompare(a.date)
    || a.meeting.start.localeCompare(b.meeting.start)
  );

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3 py-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold">
            <FileVideo className="size-5 text-[#A1A1A6]" aria-hidden="true" />
            Записи встреч
          </h1>
          <p className="mt-1 text-sm text-[#A1A1A6]">Проводите встречи и открывайте сохранённые записи и протоколы.</p>
        </div>
        <button
          type="button"
          onClick={() => setSetupOpen(!setupOpen)}
          aria-expanded={setupOpen}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-[#121212] hover:bg-[#E5E5E7] cursor-pointer sm:w-auto"
        >
          <Video className="size-4" aria-hidden="true" /> Начать встречу
        </button>
      </header>

      {setupOpen && (
        <form onSubmit={prepareMeeting} className="space-y-3 rounded-xl border border-[#383838] bg-[#222222] p-4">
          <h2 className="text-sm font-semibold">Подготовка комнаты</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs text-[#D1D1D6]">
              <span>Встреча</span>
              <select
                value={selection}
                onChange={(event) => setSelection(event.target.value)}
                autoFocus
                className="block min-h-11 w-full rounded-lg border border-[#414145] bg-[#181818] px-3 text-base scheme-dark"
              >
                <option value="">Новая встреча</option>
                {meetings.map((meeting) => <option key={meeting.id} value={meeting.id}>{meeting.start} · {meeting.title}</option>)}
              </select>
            </label>
            {!selection && (
              <label className="space-y-1 text-xs text-[#D1D1D6]">
                <span>Название новой встречи</span>
                <input required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} className="block min-h-11 w-full rounded-lg border border-[#414145] bg-[#181818] px-3 text-base" />
              </label>
            )}
          </div>
          <button type="submit" disabled={!selection && !title.trim()} className="min-h-11 rounded-full border border-[#55555A] px-4 text-sm font-medium hover:bg-[#303030] disabled:opacity-50 cursor-pointer">
            Открыть комнату
          </button>
        </form>
      )}

      <div role="group" aria-label="Показать встречи" className="inline-flex rounded-lg border border-[#383838] bg-[#1C1C1C] p-1">
        {[[false, 'Все встречи'], [true, 'С протоколом']].map(([filtered, label]) => (
          <button key={label} type="button" aria-pressed={onlyReports === filtered} onClick={() => setOnlyReports(filtered)} className={`min-h-9 rounded-md px-3 text-xs font-medium cursor-pointer ${onlyReports === filtered ? 'bg-[#303030] text-white' : 'text-[#A1A1A6]'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-[#303030] bg-[#222222]">
        {entries.length === 0 ? (
          <p className="p-4 text-sm text-[#A1A1A6]">{onlyReports ? 'Сохранённых протоколов пока нет.' : 'Пока нет встреч для записи.'}</p>
        ) : (
          <ul className="divide-y divide-[#333333]">
            {entries.map(({ meeting, date, report }) => {
              const Icon = report ? ClipboardList : Upload;
              return (
                <li key={meeting.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0 space-y-1">
                    <h2 className="break-words text-sm font-medium">{meeting.title}</h2>
                    <p className="text-xs tabular-nums text-[#A1A1A6]">
                      {dateFormat.format(new Date(date))} · {meeting.start && `${meeting.start}–${meeting.end} · `}{FORMAT_LABELS[meeting.format]}
                    </p>
                    {report?.recording && <p className="break-all text-xs text-[#D1D1D6]">{report.recording.name}</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className={`text-xs ${report?.status === 'ready' ? 'text-emerald-400' : 'text-[#A1A1A6]'}`}>
                      {report?.isDemo && report.status === 'ready'
                        ? 'Демо-протокол готов'
                        : REPORT_STATUS_LABELS[report?.status] || 'Без записи'}
                    </span>
                    {availableIds.has(meeting.id) && (
                      <button
                        type="button"
                        onClick={() => onOpenRoom(meeting)}
                        aria-label={`Открыть комнату встречи «${meeting.title}»`}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#45454A] px-3 py-1.5 text-xs font-medium sm:min-h-0 hover:bg-[#303030] cursor-pointer"
                      >
                        <Video className="size-3.5" aria-hidden="true" />
                        Открыть комнату
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenMeeting(meeting, 'report')}
                      aria-label={`${report ? 'Открыть протокол' : 'Добавить запись'} для встречи «${meeting.title}»`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#45454A] px-3 py-1.5 text-xs font-medium hover:bg-[#303030] cursor-pointer"
                    >
                      <Icon className="size-3.5" aria-hidden="true" />
                      {report ? 'Открыть протокол' : 'Добавить запись'}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
