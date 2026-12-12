import React from 'react';
import { Wallet, DoorOpen, Clock, AlertTriangle } from 'lucide-react';
import { formatRub } from '../services/api';

export function KpiCards({ kpi, meetingsCount, onOpenConflicts }) {
  const cards = [
    {
      id: 'budget',
      label: 'Бюджет встреч',
      value: formatRub(kpi.budgetRub),
      sub: `${meetingsCount} встреч · по ставкам ФОТ`,
      icon: Wallet,
    },
    {
      id: 'rooms',
      label: 'Загрузка комнат',
      value: `${kpi.roomUtilization}%`,
      sub: '4 переговорных · R1–R4',
      icon: DoorOpen,
    },
    {
      id: 'focus',
      label: 'Focus Time',
      value: `${kpi.focusTimePct}%`,
      sub: 'свободное время команды',
      icon: Clock,
    },
    {
      id: 'conflicts',
      label: 'Ожидают размещения',
      value: `${kpi.unresolvedConflicts}/${kpi.totalRequests}`,
      sub:
        kpi.unresolvedConflicts > 0
          ? 'есть заявки без слота'
          : 'все заявки согласованы',
      icon: AlertTriangle,
      highlight: kpi.unresolvedConflicts > 0,
      onClick: onOpenConflicts,
    },
  ];

  return (
    <section
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
      aria-label="Ключевые показатели расписания"
    >
      {cards.map((card) => {
        const Icon = card.icon;
        const Wrapper = card.onClick ? 'button' : 'div';
        return (
          <Wrapper
            key={card.id}
            type={card.onClick ? 'button' : undefined}
            onClick={card.onClick}
            className={`text-left rounded-xl bg-[#222222] border border-[#2A2A2A] px-4 py-3.5 transition-colors ${
              card.onClick ? 'hover:border-[#3E3E42] cursor-pointer' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[12px] text-[#98989D] font-medium">{card.label}</span>
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  card.highlight ? 'text-amber-400' : 'text-[#8E8E93]'
                }`}
                aria-hidden="true"
              />
            </div>
            <div className="text-[22px] leading-tight font-semibold text-[#F5F5F5] tabular-nums">
              {card.value}
            </div>
            <div className="text-[11px] text-[#8E8E93] mt-1 truncate">{card.sub}</div>
          </Wrapper>
        );
      })}
    </section>
  );
}
