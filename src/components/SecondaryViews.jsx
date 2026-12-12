import React from 'react';
import {
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Wallet,
  Server,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import {
  calculateMeetingCost,
  formatRub,
  FORMAT_LABELS,
  HOURLY_RATES,
  PRIORITY_META,
} from '../services/api';
import { ForumMark } from './ForumLogo';

export function HomeOverview({ kpi, conflicts, onNavigate }) {
  const unresolved = conflicts.filter((c) => !c.resolved);

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] p-6 relative overflow-hidden">
        <div className="absolute right-6 top-1/2 -translate-y-1/2 pointer-events-none">
          <ForumMark className="w-32 h-24" muted />
        </div>
        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-[#181818] border border-[#2E2E32] text-[11px] text-[#98989D]">
            <span>ФОРУМ ERP</span>
            <span>·</span>
            <span>Среда, 09.12.2026</span>
          </div>
          <h1 className="text-[22px] font-semibold text-[#F5F5F5] tracking-tight">
            Умный планировщик гибридного офиса
          </h1>
          <p className="text-[13px] text-[#98989D] leading-relaxed">
            Централизованное управление слотами переговорных R1–R4, расчёт стоимости встреч по ставкам ФОТ и автоматический подбор компромиссов для конфликтных заявок.
          </p>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('calendar')}
              className="inline-flex items-center gap-2 px-4 h-9 rounded-full bg-white text-[#121212] text-[13px] font-medium hover:bg-[#E5E5E7] transition-colors cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Открыть таймлайн</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('requests')}
              className="inline-flex items-center gap-2 px-4 h-9 rounded-full bg-[#181818] border border-[#2E2E32] text-[#F5F5F5] text-[13px] hover:bg-[#2C2C2C] transition-colors cursor-pointer"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>Заявки и конфликты ({unresolved.length})</span>
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] p-4 space-y-1.5">
          <div className="text-[12px] text-[#8E8E93]">Текущий бюджет встреч</div>
          <div className="text-[20px] font-semibold text-[#F5F5F5] tabular-nums">
            {formatRub(kpi.budgetRub)}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('finance')}
            className="inline-flex items-center gap-1 text-[12px] text-[#D1D1D6] hover:text-white pt-1 cursor-pointer"
          >
            <span>Детализация ФОТ</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] p-4 space-y-1.5">
          <div className="text-[12px] text-[#8E8E93]">Загрузка переговорных</div>
          <div className="text-[20px] font-semibold text-[#F5F5F5] tabular-nums">
            {kpi.roomUtilization}%
          </div>
          <div className="text-[11px] text-[#8E8E93]">Focus Time команды: {kpi.focusTimePct}%</div>
        </div>

        <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] p-4 space-y-1.5">
          <div className="text-[12px] text-[#8E8E93]">ИИ-парсер заявок</div>
          <div className="text-[14px] font-medium text-[#F5F5F5] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            <span>Готов к приёму задач</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('ai')}
            className="inline-flex items-center gap-1 text-[12px] text-[#D1D1D6] hover:text-white pt-1 cursor-pointer"
          >
            <span>Создать заявку текстом</span>
            <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function RequestsView({ requests, meetings, conflicts, onOpenTimeline, onOpenPlanner }) {
  return (
    <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] overflow-hidden">
      <div className="px-4 py-3 border-b border-[#2A2A2A] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-semibold text-[#F5F5F5]">
            Входящие заявки и статус планирования
          </h2>
          <p className="text-[12px] text-[#8E8E93]">
            Условия и результат размещения заявок
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onOpenTimeline} className="px-3.5 h-9 rounded-full border border-[#414145] text-xs hover:bg-[#303030] cursor-pointer">К таймлайну</button>
          <button type="button" onClick={onOpenPlanner} className="px-3.5 h-9 rounded-full bg-white text-[#121212] text-xs font-medium hover:bg-[#E5E5E7] cursor-pointer">Подобрать варианты</button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-[12px]">
          <thead>
            <tr className="border-b border-[#2A2A2A] bg-[#1A1A1A] text-[#8E8E93]">
              <th className="py-2.5 px-4 font-medium">ID</th>
              <th className="py-2.5 px-4 font-medium">Тема</th>
              <th className="py-2.5 px-4 font-medium">Приоритет</th>
              <th className="py-2.5 px-4 font-medium">Формат</th>
              <th className="py-2.5 px-4 font-medium">Длит.</th>
              <th className="py-2.5 px-4 font-medium">Участники</th>
              <th className="py-2.5 px-4 font-medium">Статус</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2A2A2A]">
            {requests.map((req) => {
              const pMeta = PRIORITY_META[req.priority];
              const scheduled = meetings.find(
                (m) => m.id === req.id || m.sourceRequest === req.id
              );
              const conflict = conflicts.find((c) => c.requestId === req.id);
              const isResolved = conflict?.resolved;

              return (
                <tr key={req.id} className="hover:bg-[#262629] transition-colors">
                  <td className="py-3 px-4 font-mono-tabular text-[#D1D1D6]">{req.id}</td>
                  <td className="py-3 px-4 font-medium text-[#F5F5F5]">{req.title}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium ${pMeta?.badgeBg}`}
                    >
                      {pMeta?.label} · {pMeta?.name}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[#D1D1D6]">
                    {FORMAT_LABELS[req.format] || req.format}
                  </td>
                  <td className="py-3 px-4 tabular-nums text-[#D1D1D6]">
                    {req.duration_min} мин
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-[#98989D]">
                    {req.required_participants.join(', ')}
                  </td>
                  <td className="py-3 px-4">
                    {scheduled ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span className="tabular-nums">
                          {scheduled.start}–{scheduled.end}
                          {scheduled.room_id ? ` (${scheduled.room_id})` : ' (Онлайн)'}
                        </span>
                      </span>
                    ) : isResolved ? (
                      <span className="inline-flex items-center gap-1.5 text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{conflict.resolvedLabel}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-amber-400">
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{conflict?.reason || 'Ожидает размещения'}</span>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function FinanceView({ employees, meetings }) {
  const totalBudget = meetings.reduce(
    (sum, m) => sum + calculateMeetingCost(m.participants, m.start, m.end),
    0
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Employee Rates Directory */}
        <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2A2A2A] flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#8E8E93]" aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-[#F5F5F5]">
              Справочник ERP-ставок ФОТ (E1–E8)
            </h2>
          </div>
          <div className="divide-y divide-[#2A2A2A]">
            {employees.map((emp) => (
              <div
                key={emp.id}
                className="px-4 py-2.5 flex items-center justify-between text-[12px]"
              >
                <div>
                  <span className="font-mono-tabular text-[#8E8E93] mr-2">{emp.id}</span>
                  <span className="font-medium text-[#F5F5F5]">{emp.name}</span>
                  <span className="text-[#8E8E93] ml-2">({emp.role})</span>
                </div>
                <span className="font-medium text-[#F5F5F5] tabular-nums">
                  {formatRub(HOURLY_RATES[emp.id] || 2400)}/ч
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Meeting Cost Breakdown */}
        <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#2A2A2A] flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[#F5F5F5]">
              Стоимость встреч в расписании
            </h2>
            <span className="text-[13px] font-semibold text-[#F5F5F5] tabular-nums">
              Итого: {formatRub(totalBudget)}
            </span>
          </div>
          <div className="divide-y divide-[#2A2A2A]">
            {meetings.map((m) => {
              const cost = calculateMeetingCost(m.participants, m.start, m.end);
              return (
                <div
                  key={m.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12px]"
                >
                  <div className="min-w-0">
                    <div className="text-[#F5F5F5] font-medium truncate">
                      {m.id} · {m.title}
                    </div>
                    <div className="text-[11px] text-[#8E8E93] tabular-nums">
                      {m.start}–{m.end} · {m.participants.join(', ')}
                    </div>
                  </div>
                  <span className="font-medium text-[#F5F5F5] tabular-nums shrink-0">
                    {formatRub(cost)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsSupportView({ mode }) {
  if (mode === 'settings') {
    return (
      <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] p-5 space-y-4 max-w-2xl">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-[#8E8E93]" aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-[#F5F5F5]">
            Параметры интеграции FastAPI + DeepSeek
          </h2>
        </div>
        <div className="rounded-xl bg-[#181818] border border-[#2A2A2A] p-3.5 text-[12px] space-y-2">
          <div className="flex justify-between">
            <span className="text-[#8E8E93]">API_BASE_URL</span>
            <code className="font-mono-tabular text-[#F5F5F5]">http://localhost:8000</code>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8E8E93]">Слой API</span>
            <span className="text-[#D1D1D6]">src/services/api.js (локальные заглушки)</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8E8E93]">Рабочее окно</span>
            <span className="tabular-nums text-[#F5F5F5]">09:00–19:00 (шаг 30 мин)</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] p-5 space-y-3 max-w-2xl">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-[#8E8E93]" aria-hidden="true" />
        <h2 className="text-[15px] font-semibold text-[#F5F5F5]">
          Справка по контрольным сценариям
        </h2>
      </div>
      <ul className="text-[12px] text-[#D1D1D6] space-y-2 leading-relaxed">
        <li>
          <strong className="text-[#F5F5F5]">REQ-1 / REQ-2:</strong> размещаются автоматически на таймлайне без конфликтов по доступности участников и комнат.
        </li>
        <li>
          <strong className="text-[#F5F5F5]">REQ-3:</strong> конфликт формата (E3 на удалёнке, запрошен очный формат). Компромисс переводит встречу в гибрид или онлайн.
        </li>
        <li>
          <strong className="text-[#F5F5F5]">REQ-4:</strong> конфликт занятости (E6 и R3 заняты M03 в 14:30–15:30). Предлагается сдвиг окна.
        </li>
        <li>
          <strong className="text-[#F5F5F5]">REQ-5:</strong> сотрудник E8 (Ольга Попова) в статусе day_off. Перенос на другую дату можно проверить, когда на неё появятся данные.
        </li>
      </ul>
    </div>
  );
}
