import React, { useState } from 'react';
import { AlertTriangle, BarChart3, Calendar, CheckSquare, ChevronRight, ClipboardList, Plus } from 'lucide-react';
import { analyzeMeeting, comparePriority, compareTasks, localDate } from '../services/analytics';
import { formatRub, PRIORITY_META } from '../services/api';
import { REPORT_STATUS_LABELS } from '../services/meetingReports';
import { PriorityBadge } from './MeetingDetails';

const panelClass = 'min-w-0 rounded-xl border border-[#2A2A2A] bg-[#222222]';
const fieldClass = 'w-full rounded-lg border border-[#38383C] bg-[#181818] px-3 py-2 text-sm text-[#F5F5F5] scheme-dark focus-visible:outline focus-visible:outline-white/60';

function TaskForm({ meetings, employees, onCreate, onCancel }) {
  function handleSubmit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const title = data.title.trim();
    if (!title) {
      const field = event.currentTarget.elements.namedItem('title');
      field.setCustomValidity('Введите название задачи.');
      field.reportValidity();
      return;
    }
    onCreate({
      ...data,
      id: crypto.randomUUID(),
      title,
      priority: Number(data.priority),
      done: false,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 border-b border-[#333333] bg-[#1C1C1C] p-4">
      <label className="block space-y-1 text-xs text-[#A1A1A6]">
        <span>Название задачи</span>
        <input name="title" required maxLength={140} className={fieldClass} autoFocus onInput={(event) => event.currentTarget.setCustomValidity('')} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-xs text-[#A1A1A6]">
          <span>Приоритет задачи</span>
          <select name="priority" defaultValue="3" className={fieldClass}>
            {Object.entries(PRIORITY_META).map(([id, meta]) => <option key={id} value={id}>{meta.label} · {meta.name}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-xs text-[#A1A1A6]">
          <span>Срок</span>
          <input name="due" type="date" className={fieldClass} />
        </label>
        <label className="block space-y-1 text-xs text-[#A1A1A6]">
          <span>Ответственный</span>
          <select name="assignee" className={fieldClass}>
            <option value="">Не назначен</option>
            {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
          </select>
        </label>
        <label className="block space-y-1 text-xs text-[#A1A1A6]">
          <span>Связь со встречей</span>
          <select name="meetingId" className={fieldClass}>
            <option value="">Без встречи</option>
            {meetings.map((meeting) => <option key={meeting.id} value={meeting.id}>{meeting.title}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#121212] hover:bg-[#E5E5E7] cursor-pointer">Добавить</button>
        <button type="button" onClick={onCancel} className="rounded-full border border-[#414145] px-4 py-2 text-xs hover:bg-[#2C2C2C] cursor-pointer">Отмена</button>
      </div>
    </form>
  );
}

function formatDate(value) {
  return new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC' }).format(new Date(value));
}

export function AnalyticsView({ workday, meetings, tasks, reports, employees, rooms, requests, conflicts, onOpenMeeting, onOpenRequests, onCreateTask, onToggleTask }) {
  const [priorityFilter, setPriorityFilter] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const today = localDate();
  const matchesPriority = (item) => priorityFilter === null || item.priority === priorityFilter;
  const toReview = requests.filter((request) =>
    !meetings.some((meeting) => meeting.id === request.id || meeting.sourceRequest === request.id)
    && conflicts.some((conflict) => conflict.requestId === request.id && !conflict.resolved)
  );
  const rankedMeetings = [...meetings, ...toReview].filter(matchesPriority).sort(
    (a, b) => comparePriority(a, b) || (a.start || '').localeCompare(b.start || '') || a.title.localeCompare(b.title, 'ru')
  );
  const rankedTasks = tasks.filter(matchesPriority).sort(compareTasks);
  const openTasks = tasks.filter((task) => !task.done);
  const archivedReports = Object.values(reports)
    .filter((report) => report.meeting && matchesPriority(report.meeting)
      && !meetings.some((meeting) => meeting.id === report.meetingId))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <section className="space-y-4">
      <header className="py-2">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <BarChart3 className="size-5 text-[#A1A1A6]" aria-hidden="true" />
          Аналитика и приоритеты
        </h1>
        <p className="mt-1 text-sm text-[#A1A1A6]">От критического P1 к низкому P4. Задачи одного приоритета упорядочены по сроку.</p>
      </header>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4" role="group" aria-label="Фильтр по приоритету">
        {Object.entries(PRIORITY_META).map(([key, meta]) => {
          const priority = Number(key);
          const isActive = priorityFilter === priority;
          const meetingCount = [...meetings, ...toReview].filter((item) => item.priority === priority).length;
          const taskCount = openTasks.filter((task) => task.priority === priority).length;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={isActive}
              onClick={() => setPriorityFilter(isActive ? null : priority)}
              style={{ borderLeftColor: meta.color }}
              className={`rounded-xl border border-l-[3px] p-3 text-left transition-colors hover:bg-[#2C2C2C] cursor-pointer ${isActive ? 'border-[#66666C] bg-[#2C2C2C]' : 'border-[#333333] bg-[#222222]'}`}
            >
              <PriorityBadge priority={priority} />
              <span className="mt-2 block text-xs text-[#D1D1D6]">Встречи · {meetingCount}</span>
              <span className="mt-0.5 block text-xs text-[#A1A1A6]">Открытые задачи · {taskCount}</span>
            </button>
          );
        })}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section className={panelClass}>
          <div className="flex items-center justify-between gap-2 border-b border-[#333333] px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <Calendar className="size-4 text-[#A1A1A6]" aria-hidden="true" />
              Встречи
            </h2>
            <span className="shrink-0 text-xs tabular-nums text-[#A1A1A6]">{formatDate(workday.date)}</span>
          </div>
          {rankedMeetings.length === 0 && <p className="px-4 py-5 text-sm text-[#A1A1A6]">Встреч с таким приоритетом нет.</p>}
          <ul className="divide-y divide-[#333333]">
            {rankedMeetings.map((meeting) => {
              const planned = Boolean(meeting.start);
              const report = reports[meeting.id];
              const request = requests.find((item) => item.id === (meeting.sourceRequest || meeting.id));
              const summary = planned ? analyzeMeeting(meeting, meetings, employees, rooms, request) : null;
              return (
                <li key={meeting.id} className="flex flex-wrap items-center">
                  <button
                    type="button"
                    onClick={() => planned ? onOpenMeeting(meeting) : onOpenRequests()}
                    className="flex min-w-[180px] flex-1 items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#2C2C2C] focus-visible:outline-white/60 cursor-pointer"
                  >
                    <span className="min-w-0 space-y-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <PriorityBadge priority={meeting.priority} />
                        <span className="break-words text-sm font-medium">{meeting.title}</span>
                      </span>
                      {planned ? (
                        <span className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-[#A1A1A6]">
                          <span>{meeting.start}–{meeting.end}</span>
                          <span>{formatRub(summary.cost)}</span>
                          {summary.warnings.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-amber-400">
                              <AlertTriangle className="size-3" aria-hidden="true" /> Требует внимания
                            </span>
                          )}
                        </span>
                      ) : <span className="block text-xs text-amber-400">Заявка · нужно согласовать слот</span>}
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-[#A1A1A6]" aria-hidden="true" />
                  </button>
                  {planned && (
                    <button
                      type="button"
                      onClick={() => onOpenMeeting(meeting, 'report')}
                      aria-label={`Открыть протокол встречи «${meeting.title}»`}
                      className={`m-2 inline-flex items-center gap-1.5 rounded-md border border-[#414145] px-2 py-1.5 text-xs hover:bg-[#2C2C2C] cursor-pointer ${report?.status === 'ready' ? 'text-emerald-400' : 'text-[#D1D1D6]'}`}
                    >
                      <ClipboardList className="size-3.5" aria-hidden="true" />
                      {REPORT_STATUS_LABELS[report?.status] || 'Протокол'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className={panelClass}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#333333] px-4 py-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <CheckSquare className="size-4 text-[#A1A1A6]" aria-hidden="true" />
              Задачи
            </h2>
            <button type="button" onClick={() => setFormOpen(!formOpen)} aria-expanded={formOpen} className="inline-flex items-center gap-1.5 rounded-full border border-[#414145] px-3 py-1.5 text-xs hover:bg-[#2C2C2C] cursor-pointer">
              <Plus className="size-3.5" aria-hidden="true" /> Новая задача
            </button>
          </div>
          {formOpen && (
            <TaskForm
              meetings={meetings}
              employees={employees}
              onCancel={() => setFormOpen(false)}
              onCreate={(task) => {
                onCreateTask(task);
                if (!matchesPriority(task)) setPriorityFilter(null);
                setFormOpen(false);
              }}
            />
          )}
          {rankedTasks.length === 0 && <p className="px-4 py-5 text-sm text-[#A1A1A6]">Задач с таким приоритетом нет.</p>}
          <ul className="divide-y divide-[#333333]">
            {rankedTasks.map((task) => {
              const linkedMeeting = meetings.find((meeting) => meeting.id === task.meetingId);
              const assignee = employees.find((employee) => employee.id === task.assignee);
              const overdue = !task.done && task.due && task.due < today;
              return (
                <li key={task.id} className="flex items-start gap-3 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={task.done}
                    onChange={() => onToggleTask(task.id)}
                    aria-label={`Выполнена задача «${task.title}»`}
                    className="mt-1 size-4 shrink-0 accent-white cursor-pointer"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityBadge priority={task.priority} />
                      <span className={`break-words text-sm font-medium ${task.done ? 'text-[#A1A1A6] line-through' : ''}`}>{task.title}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-[#A1A1A6]">
                      {assignee && <span>{assignee.name}</span>}
                      <span className={overdue ? 'text-amber-400' : ''}>
                        {task.due ? `${overdue ? 'Просрочено · ' : 'Срок · '}${formatDate(task.due)}` : 'Без срока'}
                      </span>
                      {linkedMeeting && (
                        <button type="button" onClick={() => onOpenMeeting(linkedMeeting)} className="text-[#D1D1D6] underline decoration-[#67676D] underline-offset-2 hover:text-white cursor-pointer">
                          {linkedMeeting.title}
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {archivedReports.length > 0 && (
        <section className={panelClass} aria-labelledby="archived-reports-title">
          <h2 id="archived-reports-title" className="flex items-center gap-2 border-b border-[#333333] px-4 py-3 text-sm font-semibold">
            <ClipboardList className="size-4 text-[#A1A1A6]" aria-hidden="true" />
            Протоколы вне расписания
          </h2>
          <ul className="divide-y divide-[#333333]">
            {archivedReports.map((report) => (
              <li key={report.meetingId}>
                <button
                  type="button"
                  onClick={() => onOpenMeeting(report.meeting, 'report')}
                  className="flex w-full flex-wrap items-center gap-2 px-4 py-3 text-left text-sm hover:bg-[#2C2C2C] cursor-pointer"
                >
                  <PriorityBadge priority={report.meeting.priority} />
                  <span className="grow break-words">{report.meeting.title}</span>
                  <span className="text-xs text-[#A1A1A6]">{formatDate(report.workdayDate)} · {REPORT_STATUS_LABELS[report.status]}</span>
                  <ChevronRight className="size-4 text-[#A1A1A6]" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
