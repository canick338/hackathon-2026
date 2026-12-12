import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronRight, Download, ListChecks, Plus, Upload } from 'lucide-react';
import { FORMAT_LABELS, PRIORITY_META, timeToMinutes } from '../services/api';
import { buildSchedulePlan, findMeetingOptions, placementKey, STRATEGIES } from '../services/planner';
import { apiRequest, SERVER_MODE } from '../services/serverApi';
import { EXAMPLE_REQUESTS, parsePlannerDocument, readPlannerRequests, readPlannerScenario } from '../services/plannerImport';
import scheduleFixture from '../data/schedule_data.json';
import { downloadBlob } from '../services/reportExport';
import { PriorityBadge } from './MeetingDetails';

const panel = 'rounded-xl border border-[#303030] bg-[#222222]';
const field = 'block min-h-10 w-full rounded-lg border border-[#414145] bg-[#181818] px-2.5 text-base text-[#F5F5F5] scheme-dark sm:text-sm';
const primary = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-[#121212] hover:bg-[#E5E5E7] disabled:opacity-45 cursor-pointer';
const secondary = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border border-[#414145] px-3 text-xs font-medium hover:bg-[#303030] disabled:opacity-45 cursor-pointer';

const EQUIPMENT = { vcs: 'ВКС', screen: 'Экран', projector: 'Проектор', board: 'Доска' };

function RequestForm({ employees, rooms, workday, onCreate, onClose }) {
  const [format, setFormat] = useState('online');
  const [error, setError] = useState('');
  const equipment = [...new Set(rooms.flatMap((room) => room.equipment))];
  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = form.get('title').trim();
    const start = form.get('from');
    const end = form.get('to');
    const required = employees.filter((person) => form.get(person.id) === 'required').map((person) => person.id);
    const optional = employees.filter((person) => form.get(person.id) === 'optional').map((person) => person.id);
    if (!title || !required.length) {
      setError('Укажите тему и хотя бы одного обязательного участника.');
      return;
    }
    if ((start || end) && (!start || !end || start >= end)) {
      setError('Укажите обе границы окна. Начало должно быть раньше окончания.');
      return;
    }
    onCreate({
      id: `REQ-${crypto.randomUUID()}`, title, priority: Number(form.get('priority')), duration_min: Number(form.get('duration')),
      format, required_participants: required, optional_participants: optional, required_equipment: form.getAll('equipment'),
      preferred_window: start ? [start, end] : null,
    });
  }
  return (
    <form onSubmit={submit} className={`${panel} space-y-3 p-4`}>
      <h2 className="text-sm font-semibold">Условия заявки</h2>
      <label className="block space-y-1 text-xs text-[#A1A1A6]">
        <span>Тема встречи</span>
        <input name="title" required maxLength={140} className={field} autoFocus />
      </label>
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
        <label className="space-y-1 text-xs text-[#A1A1A6]">
          <span>Приоритет</span>
          <select name="priority" defaultValue="2" className={field}>
            {Object.entries(PRIORITY_META).map(([value, meta]) => <option key={value} value={value}>{meta.label} · {meta.name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs text-[#A1A1A6]">
          <span>Длительность, мин</span>
          <input name="duration" type="number" required min={1} max={timeToMinutes(workday.end) - timeToMinutes(workday.start)} defaultValue={60} className={field} />
        </label>
        <label className="space-y-1 text-xs text-[#A1A1A6]">
          <span>Формат</span>
          <select name="format" className={field} value={format} onChange={(event) => setFormat(event.target.value)}>
            {Object.entries(FORMAT_LABELS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs text-[#A1A1A6]">
          <span>Окно с</span>
          <input name="from" type="time" min={workday.start} max={workday.end} className={field} />
        </label>
        <label className="space-y-1 text-xs text-[#A1A1A6]">
          <span>Окно до</span>
          <input name="to" type="time" min={workday.start} max={workday.end} className={field} />
        </label>
      </div>
      {format !== 'online' && (
        <fieldset className="flex flex-wrap gap-3 text-xs text-[#D1D1D6]">
          <legend className="mb-1.5 text-[#A1A1A6]">Обязательное оборудование</legend>
          {equipment.map((item) => <label key={item} className="inline-flex items-center gap-1.5"><input className="accent-white" type="checkbox" name="equipment" value={item} />{EQUIPMENT[item] || item}</label>)}
        </fieldset>
      )}
      <fieldset className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="mb-1.5 text-xs text-[#A1A1A6]">Участники</legend>
        {employees.map((person) => (
          <label key={person.id} className="space-y-1 text-xs">
            <span className="block">{person.name} {person.mode === 'day_off' && <span className="text-[#A1A1A6]">· выходной</span>}</span>
            <select name={person.id} className={field}>
              <option value="">Не участвует</option>
              <option value="required">Обязательный</option>
              <option value="optional">Необязательный</option>
            </select>
          </label>
        ))}
      </fieldset>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primary}>Добавить и рассчитать</button>
        <button type="button" onClick={onClose} className={secondary}>Отмена</button>
      </div>
    </form>
  );
}

function canApply(schedule, current) {
  const ids = new Set(schedule.map((meeting) => meeting.id));
  return current.every((meeting) => ids.has(meeting.id));
}

export function PlanningView({ input, onCreateRequest, onImportRequests, onApplySchedule, onOpenCalendar, notice }) {
  const [mode, setMode] = useState('priority');
  const [pendingOnly, setPendingOnly] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [importStatus, setImportStatus] = useState(null);
  const [importing, setImporting] = useState(false);
  const importRef = useRef(null);
  const [importOpen, setImportOpen] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [scenario, setScenario] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [serverResult, setServerResult] = useState(null);
  const [serverError, setServerError] = useState('');
  const planned = useMemo(() => new Set(input.meetings.map((item) => item.sourceRequest || item.id)), [input.meetings]);
  const demoVariants = useMemo(() => {
    if (SERVER_MODE) return [];
    const requests = pendingOnly ? input.allRequests.filter((item) => !planned.has(item.id)) : input.allRequests;
    return STRATEGIES.map((strategy) => buildSchedulePlan({ ...input, requests }, strategy.id));
  }, [input, pendingOnly, planned]);
  useEffect(() => {
    if (!SERVER_MODE) return;
    const controller = new AbortController();
    setServerError('');
    apiRequest(`/schedule/variants?pending_only=${pendingOnly}`, { signal: controller.signal }).then((result) =>
      setServerResult({ ...result, pendingOnly })
    ).catch((error) => { if (!controller.signal.aborted) setServerError(error.message); });
    return () => controller.abort();
  }, [input.version, pendingOnly]);
  const variants = SERVER_MODE
    ? serverResult?.version === input.version && serverResult.pendingOnly === pendingOnly ? serverResult.plans : []
    : demoVariants;
  const plan = variants.find((variant) => variant.mode === mode);
  const currentKeys = new Set(input.meetings.map(placementKey));
  const changes = plan?.schedule.filter((meeting) => !currentKeys.has(placementKey(meeting))).length || 0;
  const planSafe = Boolean(plan && canApply(plan.schedule, input.meetings));
  const scheduleContext = { mode, pending_only: pendingOnly };
  const toNames = (ids) => (ids || []).map((id) => input.employees.find((person) => person.id === id)?.name || id).join(', ');
  const roomName = (id) => input.rooms.find((room) => room.id === id)?.name || 'Онлайн';

  async function loadJsonFile(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setImportStatus(null);
    setScenario(null);
    setJsonText('');
    try {
      if (file.size > 1024 * 1024) throw new Error('Максимальный размер JSON — 1 МБ.');
      const text = await file.text();
      parsePlannerDocument(text);
      setJsonText(text);
      setImportStatus({ text: `Файл «${file.name}» прочитан. Выберите, что сделать с данными.` });
    } catch (error) {
      setImportStatus({ error: true, text: error.message });
    }
  }

  async function processJson(preview) {
    setImporting(true);
    setImportStatus(null);
    setScenario(null);
    try {
      const document = parsePlannerDocument(jsonText);
      if (preview) {
        const sample = readPlannerScenario(document);
        setScenario({ sample, plans: STRATEGIES.map(({ id }) => buildSchedulePlan(sample, id)) });
        return;
      }
      const result = await onImportRequests(readPlannerRequests(document, input));
      setImportStatus({ text: `Добавлено заявок: ${result.added}. Уже в планировщике: ${result.skipped}.` });
    } catch (error) {
      setImportStatus({ error: true, text: error.message });
    } finally {
      setImporting(false);
    }
  }

  function downloadExample() {
    const file = new Blob([JSON.stringify({ ...scheduleFixture, ...EXAMPLE_REQUESTS }, null, 2)], { type: 'application/json' });
    downloadBlob(file, 'planner-example.json');
  }

  function applyOption(option, requestId) {
    const updates = [option.meeting, ...option.moves.map(({ meeting }) => meeting)];
    const changedIds = new Set(updates.map((meeting) => meeting.id));
    const schedule = [...plan.schedule.filter((meeting) => !changedIds.has(meeting.id)), ...updates];
    onApplySchedule(schedule, option.change, { ...scheduleContext, request_id: requestId, option_id: option.id });
  }

  return (
    <section className="space-y-3.5">
      <header className="flex flex-wrap items-center justify-between gap-2 py-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold"><ListChecks className="size-5 text-[#A1A1A6]" aria-hidden="true" /> Умный планировщик</h1>
          <p className="mt-1 text-xs text-[#A1A1A6]">
            {input.workday.date.split('-').reverse().join('.')} · {input.workday.start}–{input.workday.end} · шаг {input.workday.slot_minutes} мин · {input.employees.length} сотрудников · {input.rooms.length} переговорных
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={downloadExample} className={secondary}><Download className="size-4" aria-hidden="true" /> Пример JSON</button>
          <button type="button" aria-expanded={importOpen} onClick={() => setImportOpen(!importOpen)} className={secondary}>
            <Upload className="size-4" aria-hidden="true" /> Импорт JSON
          </button>
          <button type="button" onClick={() => setFormOpen(!formOpen)} aria-expanded={formOpen} className={primary}>
            <Plus className="size-4" aria-hidden="true" /> Новая заявка
          </button>
        </div>
      </header>
      {importOpen && (
        <div className={`${panel} space-y-3 p-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="planner-json" className="text-sm font-semibold">Данные для планировщика</label>
            <input ref={importRef} type="file" accept=".json,application/json,text/plain" className="hidden" onChange={loadJsonFile} />
            <button type="button" disabled={importing} onClick={() => importRef.current?.click()} className={secondary}>Выбрать файл</button>
          </div>
          <textarea id="planner-json" value={jsonText} onChange={(event) => {
            setJsonText(event.target.value); setImportStatus(null); setScenario(null);
          }} className={`${field} min-h-28 py-2 font-mono`} spellCheck={false} placeholder="Вставьте JSON или выберите файл" />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={importing || !jsonText.trim()} onClick={() => processJson(true)} className={secondary}>Рассчитать тестовый сценарий</button>
            <button type="button" disabled={importing || !jsonText.trim()} onClick={() => processJson(false)} className={primary}>Импортировать заявки в календарь</button>
          </div>
          <p className="text-xs text-[#A1A1A6]">Тестовый расчёт использует свой рабочий день, сотрудников, комнаты и занятость. Импорт добавляет заявки к общему расписанию.</p>
        </div>
      )}
      {importOpen && scenario && (
        <section className={`${panel} space-y-3 p-4`} aria-label="Результаты тестового сценария">
          <h2 className="text-sm font-semibold">Тестовый расчёт · {scenario.sample.workday.date}</h2>
          {scenario.plans.map((variant) => (
            <details key={variant.mode} className="rounded-lg border border-[#414145] p-2.5">
              <summary className="cursor-pointer text-sm">{STRATEGIES.find(({ id }) => id === variant.mode)?.label} · размещено {variant.metrics.placed}/{variant.metrics.total}</summary>
              <ul className="mt-2 space-y-1.5 text-xs text-[#A1A1A6]">
                {variant.report.map(({ request, meeting, reason }) => (
                  <li key={request.id} className="break-words">
                    <span className="text-[#F5F5F5]">{request.id} · {request.title}</span>
                    {meeting ? ` · ${meeting.start}–${meeting.end} · ${FORMAT_LABELS[meeting.format]}${meeting.room_id ? ` · ${scenario.sample.rooms.find((room) => room.id === meeting.room_id)?.name}` : ''}` : ` · ${reason}`}
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      )}
      {importStatus && <p role={importStatus.error ? 'alert' : 'status'} className={`text-xs ${importStatus.error ? 'text-red-400' : 'text-emerald-400'}`}>{importStatus.text}</p>}
      {formOpen && (
        <RequestForm employees={input.employees} rooms={input.rooms} workday={input.workday}
          onClose={() => setFormOpen(false)} onCreate={(request) => { onCreateRequest(request); setFormOpen(false); }} />
      )}

      <section className={`${panel} overflow-hidden`} aria-labelledby="strategy-title">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h2 id="strategy-title" className="text-sm font-semibold">Варианты расписания</h2>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#D1D1D6]">
            <input type="checkbox" className="accent-white" checked={pendingOnly} onChange={(event) => setPendingOnly(event.target.checked)} />
            Только неразмещённые заявки
          </label>
        </div>
        {variants.length === 0 && <p role="status" className="px-4 pb-3 text-xs text-[#A1A1A6]">{serverError || 'Рассчитываем варианты…'}</p>}
        <div className="overflow-x-auto">
          <table className="min-w-[550px] w-full border-collapse text-left text-xs">
            <thead className="border-y border-[#333333] bg-[#191919] text-[#A1A1A6]">
              <tr>{['Стратегия', 'Размещено', 'P1–P2', 'Разрывы в 1 слот', 'Загрузка комнат'].map((title) => <th key={title} className="px-4 py-2 font-medium" scope="col">{title}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-[#333333]">
              {variants.map(({ mode: id, metrics }) => {
                const strategy = STRATEGIES.find((item) => item.id === id);
                return (
                  <tr key={id} className={mode === id ? 'bg-[#2C2C2C]' : ''}>
                    <td className="px-4 py-3">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input type="radio" name="schedule-strategy" checked={mode === id} onChange={() => { setMode(id); setExpanded(null); }} className="accent-white" />
                        <span><span className="block text-sm font-medium">{strategy.label}</span><span className="mt-0.5 block text-[#A1A1A6]">{strategy.hint}</span></span>
                      </label>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{metrics.placed}/{metrics.total}</td>
                    <td className="px-4 py-3 tabular-nums">{metrics.importantPlaced}/{metrics.importantTotal}</td>
                    <td className="px-4 py-3 tabular-nums">{metrics.gaps}</td>
                    <td className="px-4 py-3 tabular-nums">{metrics.roomUtilization}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {plan && <details className={`${panel} overflow-hidden`}>
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Предпросмотр календаря</summary>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[550px] text-left text-xs">
            <thead className="border-y border-[#333333] bg-[#191919] text-[#A1A1A6]">
              <tr>{['Время', 'Встреча', 'Место', 'Участники', 'Статус'].map((label) => <th key={label} scope="col" className="px-4 py-2 font-medium">{label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-[#333333]">
              {[...plan.schedule].sort((a, b) => a.start.localeCompare(b.start)).map((item) => (
                <tr key={item.id}>
                  <td className="whitespace-nowrap px-4 py-2 tabular-nums">{item.start}–{item.end}</td>
                  <td className="px-4 py-2 font-medium">{item.title}</td>
                  <td className="px-4 py-2 text-[#D1D1D6]">{roomName(item.room_id)}</td>
                  <td className="px-4 py-2 text-[#D1D1D6]">{toNames(item.participants)}</td>
                  <td className="whitespace-nowrap px-4 py-2 text-[#A1A1A6]">{currentKeys.has(placementKey(item)) ? 'В календаре' : 'Предложение'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>}

      {plan && <section className={`${panel} overflow-hidden`} aria-labelledby="plan-detail-title">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#333333] px-4 py-3">
          <div>
            <h2 id="plan-detail-title" className="text-sm font-semibold">Результат по заявкам</h2>
            <p className="mt-0.5 text-xs text-[#A1A1A6]">{planSafe ? `Изменения календаря · ${changes}` : 'В этом варианте часть уже размещённых заявок теряет слот. Выберите другой вариант или только неразмещённые заявки.'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onOpenCalendar} className={secondary}><CalendarDays className="size-4" aria-hidden="true" /> Календарь</button>
            <button type="button" onClick={() => onApplySchedule(plan.schedule, null, scheduleContext)} disabled={!planSafe || changes === 0} className={primary}>Применить вариант</button>
          </div>
        </div>
        {notice && <p role="status" className="px-4 py-2 text-xs text-[#D1D1D6]">{notice}</p>}
        {!plan.report.length && <p className="p-4 text-sm text-[#A1A1A6]">Все заявки уже размещены.</p>}
        <ul className="divide-y divide-[#333333]">
          {plan.report.map(({ request, meeting, reason, status }) => {
            const options = expanded === request.id ? findMeetingOptions({ ...input, meetings: plan.schedule }, request, mode, meeting) : [];
            return (
              <li key={request.id} className="space-y-2 px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2"><PriorityBadge priority={request.priority} /><h3 className="break-words text-sm font-medium">{request.title}</h3></div>
                    <p className="text-xs text-[#A1A1A6]">Условия · {request.duration_min} мин · {FORMAT_LABELS[request.format]}{request.preferred_window && ` · ${request.preferred_window.join('–')}`}{request.required_equipment?.length > 0 && ` · ${request.required_equipment.map((item) => EQUIPMENT[item] || item).join(', ')}`}</p>
                    <p className="text-xs text-[#A1A1A6]">Обязательные · {toNames(request.required_participants)}{request.optional_participants?.length > 0 && ` · Дополнительно: ${toNames(request.optional_participants)}`}</p>
                    {meeting ? (
                      <p className="text-xs text-emerald-400">{meeting.start}–{meeting.end} · {roomName(meeting.room_id)} · {FORMAT_LABELS[meeting.format]} · {toNames(meeting.participants)}</p>
                    ) : <p className={`text-xs ${status === 'invalid' ? 'text-red-400' : 'text-amber-400'}`}>{reason}</p>}
                  </div>
                  {status !== 'invalid' && (
                    <button type="button" className={secondary} onClick={() => setExpanded(expanded === request.id ? null : request.id)} aria-expanded={expanded === request.id}>
                      <ChevronRight className={`size-3.5 ${expanded === request.id ? 'rotate-90' : ''}`} aria-hidden="true" />{meeting ? 'Другие слоты' : 'Компромиссы'}
                    </button>
                  )}
                </div>
                {expanded === request.id && (
                  <ul className="space-y-2 rounded-lg border border-[#383838] bg-[#1B1B1B] p-3">
                    {options.length === 0 && <li className="text-xs text-[#A1A1A6]">При текущих условиях других вариантов нет.</li>}
                    {options.map((option) => {
                      const restored = new Set([...plan.schedule.map((item) => item.id), option.meeting.id]);
                      const safe = input.meetings.every((item) => restored.has(item.id));
                      return (
                        <li key={option.id} className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <p className="text-xs font-medium">{option.label} · {FORMAT_LABELS[option.meeting.format]}</p>
                            <p className="text-xs text-[#A1A1A6]">{option.change} {toNames(option.meeting.participants)}</p>
                          </div>
                          <button type="button" disabled={!safe} onClick={() => applyOption(option, request.id)} className={secondary}>Применить вариант с этим слотом</button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </section>}
    </section>
  );
}
