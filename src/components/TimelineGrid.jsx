import React, { useMemo, useState } from 'react';
import {
  DoorOpen,
  FileVideo,
  Users,
  Video,
  Monitor,
  Lock,
  X,
} from 'lucide-react';
import {
  calculateMeetingCost,
  formatRub,
  FORMAT_LABELS,
  minutesToTime,
  PRIORITY_META,
  timeToMinutes,
} from '../services/api';

const DAY_START_MIN = 9 * 60; // 09:00
const DAY_END_MIN = 19 * 60; // 19:00
const SLOT_MINUTES = 30;
const TOTAL_SLOTS = (DAY_END_MIN - DAY_START_MIN) / SLOT_MINUTES; // 20 slots

const TIME_SLOTS = Array.from({ length: TOTAL_SLOTS }, (_, idx) => {
  const start = DAY_START_MIN + idx * SLOT_MINUTES;
  return {
    index: idx,
    startMin: start,
    endMin: start + SLOT_MINUTES,
    label: minutesToTime(start),
    isHour: start % 60 === 0,
  };
});

function assignLanes(events) {
  const sorted = [...events].sort(
    (a, b) => timeToMinutes(a.start) - timeToMinutes(b.start)
  );
  const laneEnds = [];
  const positioned = sorted.map((ev) => {
    const startM = timeToMinutes(ev.start);
    const endM = timeToMinutes(ev.end);
    let lane = laneEnds.findIndex((endTime) => endTime <= startM);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(endM);
    } else {
      laneEnds[lane] = endM;
    }
    return { ...ev, lane };
  });
  return { positioned, laneCount: Math.max(1, laneEnds.length) };
}

export function TimelineGrid({
  viewMode,
  onChangeViewMode,
  rooms,
  employees,
  meetings,
  onOpenMeeting,
  onOpenRoom,
  onOpenRecordings,
  selectedFilter,
  onClearFilter,
}) {

  const [mobileGrid, setMobileGrid] = useState(false);
  const mobileMeetings = meetings.filter((meeting) => {
    if (selectedFilter?.type === 'room') return meeting.room_id === selectedFilter.id;
    if (selectedFilter?.type === 'employee') return meeting.participants.includes(selectedFilter.id);
    return true;
  }).sort((a, b) => a.start.localeCompare(b.start));

  const visibleRows = useMemo(() => {
    if (viewMode === 'rooms') {
      const roomRows = [
        ...rooms.map((r) => ({
          id: r.id,
          title: r.name,
          subtitle: `${r.capacity} мест${
            r.equipment?.length ? ` · ${r.equipment.join(', ')}` : ' · базовый'
          }`,
          kind: 'room',
          raw: r,
        })),
        {
          id: 'ONLINE',
          title: 'Онлайн / ВКС',
          subtitle: 'Без переговорной комнаты',
          kind: 'online',
          raw: null,
        },
      ];
      if (selectedFilter?.type === 'room') {
        return roomRows.filter((r) => r.id === selectedFilter.id);
      }
      return roomRows;
    }

    const empRows = employees.map((e) => ({
      id: e.id,
      title: e.name,
      subtitle: `${e.role} · ${
        e.mode === 'day_off'
          ? 'выходной'
          : e.mode === 'remote'
          ? 'удалённо'
          : 'в офисе'
      }`,
      kind: 'employee',
      raw: e,
    }));
    if (selectedFilter?.type === 'employee') {
      return empRows.filter((r) => r.id === selectedFilter.id);
    }
    return empRows;
  }, [viewMode, rooms, employees, selectedFilter]);

  const getRowEvents = (row) => {
    if (viewMode === 'rooms') {
      if (row.id === 'ONLINE') {
        return meetings.filter((m) => m.format === 'online' || !m.room_id);
      }
      return meetings.filter((m) => m.room_id === row.id);
    }

    const emp = row.raw;
    if (!emp || emp.mode === 'day_off') return [];

    const assigned = meetings.filter((m) => m.participants.includes(emp.id));
    const external = (emp.busy_slots || [])
      .filter((s) => s.meeting_id.startsWith('EXT-'))
      .map((s) => ({
        id: `${emp.id}-${s.meeting_id}`,
        title: `Внешний слот (${s.meeting_id})`,
        priority: 4,
        start: s.start,
        end: s.end,
        format: 'online',
        room_id: null,
        participants: [emp.id],
        isExternal: true,
      }));
    return [...assigned, ...external];
  };

  return (
    <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] flex flex-col min-w-0">
      {/* Timeline Toolbar */}
      <div className="px-4 py-3 border-b border-[#2A2A2A] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Segmented Toggle */}
          <div
            className={`p-0.5 rounded-lg bg-[#181818] border border-[#2A2A2A] ${mobileGrid ? 'inline-flex' : 'hidden md:inline-flex'}`}
            role="group"
            aria-label="Режим отображения таймлайна"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('rooms')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                viewMode === 'rooms'
                  ? 'bg-[#2C2C2C] text-[#F5F5F5]'
                  : 'text-[#8E8E93] hover:text-[#F5F5F5]'
              }`}
            >
              <DoorOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>По переговорным</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('employees')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer ${
                viewMode === 'employees'
                  ? 'bg-[#2C2C2C] text-[#F5F5F5]'
                  : 'text-[#8E8E93] hover:text-[#F5F5F5]'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>По сотрудникам</span>
            </button>
          </div>

          <div className="inline-flex rounded-lg border border-[#414145] p-0.5 md:hidden" role="group" aria-label="Вид календаря">
            {[[false, 'Список'], [true, 'Сетка']].map(([grid, label]) => (
              <button
                key={label}
                type="button"
                onClick={() => setMobileGrid(grid)}
                aria-pressed={mobileGrid === grid}
                className={`min-h-10 rounded-md px-2.5 text-xs ${mobileGrid === grid ? 'bg-[#303030] text-white' : 'text-[#A1A1A6]'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onOpenRecordings}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#414145] px-3 py-1.5 text-xs text-[#F5F5F5] hover:bg-[#2C2C2C] cursor-pointer"
          >
            <FileVideo className="size-3.5 text-[#A1A1A6]" aria-hidden="true" />
            Записи встреч
          </button>

          {selectedFilter && (
            <button
              type="button"
              onClick={onClearFilter}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#2C2C2C] border border-[#3E3E42] text-[11px] text-[#F5F5F5] hover:bg-[#36363A] transition-colors cursor-pointer"
            >
              <span>Фильтр: {selectedFilter.label}</span>
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Legend */}
        <div className={`flex-wrap items-center gap-3 text-[11px] text-[#98989D] ${mobileGrid ? 'flex' : 'hidden md:flex'}`}>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-3 rounded-xs bg-[#EF4444]" /> P1
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-3 rounded-xs bg-[#F59E0B]" /> P2
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-3 rounded-xs bg-[#3B82F6]" /> P3
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-1.5 h-3 rounded-xs bg-[#6B7280]" /> P4
          </span>
          {viewMode === 'employees' && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border border-[#3A3A3E] bg-hatch-lunch" />
                Обед
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs border border-[#2A2A2A] bg-[#131313]" />
                Вне смены
              </span>
            </>
          )}
        </div>
      </div>

      {!mobileGrid && (
        <ul className="divide-y divide-[#333333] md:hidden" aria-label="Встречи по времени">
          {mobileMeetings.length === 0 && <li className="p-4 text-sm text-[#A1A1A6]">В этом расписании нет встреч.</li>}
          {mobileMeetings.map((meeting) => {
            const priority = PRIORITY_META[meeting.priority];
            const room = rooms.find((item) => item.id === meeting.room_id);
            return (
              <li key={meeting.id} className="flex flex-wrap items-center gap-2 border-l-[3px] px-3 py-2.5" style={{ borderLeftColor: priority?.color || '#414145' }}>
                <button type="button" onClick={() => onOpenMeeting(meeting)} className="min-h-11 min-w-0 flex-1 space-y-1 rounded-md text-left hover:text-white cursor-pointer">
                  <span className="block break-words text-sm font-medium">{meeting.title}</span>
                  <span className="block text-xs tabular-nums text-[#A1A1A6]">{meeting.start}–{meeting.end} · {room?.name || FORMAT_LABELS[meeting.format]}{priority ? ` · ${priority.label}` : ''}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRoom(meeting)}
                  aria-label={`Открыть комнату встречи «${meeting.title}»`}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-[#45454A] px-2.5 text-xs hover:bg-[#303030] cursor-pointer"
                >
                  <Video className="size-3.5" aria-hidden="true" /> Комната
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Scrollable Timeline Matrix */}
      <div className={`overflow-x-auto ${mobileGrid ? '' : 'hidden md:block'}`}>
        <div className="min-w-[820px]">
          {/* Time Header */}
          <div className="grid grid-cols-[164px_1fr] border-b border-[#2A2A2A] bg-[#1A1A1A]">
            <div className="sticky left-0 z-20 bg-[#1A1A1A] border-r border-[#2A2A2A] px-3 py-2 text-[11px] font-medium text-[#8E8E93] flex items-center justify-between">
              <span>{viewMode === 'rooms' ? 'Переговорная' : 'Сотрудник'}</span>
              <span className="tabular-nums text-[#6E6E73]">09.12</span>
            </div>
            <div className="grid grid-cols-20">
              {TIME_SLOTS.map((slot) => (
                <div
                  key={slot.label}
                  className={`py-2 px-1 text-[10px] tabular-nums border-l ${
                    slot.isHour
                      ? 'border-[#333338] text-[#C7C7CC] font-medium'
                      : 'border-[#252528] text-[#6E6E73]'
                  }`}
                >
                  {slot.isHour ? slot.label : ''}
                </div>
              ))}
            </div>
          </div>

          {/* Resource Rows */}
          <div className="divide-y divide-[#2A2A2A]">
            {visibleRows.map((row) => {
              const emp = row.kind === 'employee' ? row.raw : null;
              const isDayOff = emp?.mode === 'day_off';
              const workStartMin = emp?.work_hours
                ? timeToMinutes(emp.work_hours[0])
                : DAY_START_MIN;
              const workEndMin = emp?.work_hours
                ? timeToMinutes(emp.work_hours[1])
                : DAY_END_MIN;
              const lunchStartMin = emp?.lunch_break
                ? timeToMinutes(emp.lunch_break[0])
                : null;
              const lunchEndMin = emp?.lunch_break
                ? timeToMinutes(emp.lunch_break[1])
                : null;

              const rowEvents = getRowEvents(row);
              const { positioned, laneCount } = assignLanes(rowEvents);
              const rowHeight = Math.max(66, laneCount * 56 + 10);

              return (
                <div
                  key={row.id}
                  className="grid grid-cols-[164px_1fr] bg-[#181818]"
                  style={{ minHeight: `${rowHeight}px` }}
                >
                  {/* Sticky Resource Label */}
                  <div
                    className={`sticky left-0 z-10 border-r border-[#2A2A2A] px-3 py-2.5 flex flex-col justify-center ${
                      isDayOff ? 'bg-[#151515]' : 'bg-[#181818]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[12px] font-medium truncate ${
                          isDayOff ? 'text-[#78787D]' : 'text-[#F5F5F5]'
                        }`}
                      >
                        {row.title.replace('Переговорная ', '').replace('Конференц-зал ', '')}
                      </span>
                      <span className="text-[10px] font-mono-tabular text-[#6E6E73] shrink-0">
                        {row.id === 'ONLINE' ? 'ВКС' : row.id}
                      </span>
                    </div>
                    <div className="text-[10px] text-[#8E8E93] truncate mt-0.5 flex items-center gap-1">
                      {isDayOff && <Lock className="w-2.5 h-2.5 text-[#6E6E73] shrink-0" aria-hidden="true" />}
                      <span className="truncate">{row.subtitle}</span>
                    </div>
                  </div>

                  {/* 20-Slot Track */}
                  <div className="relative">
                    {/* Background 30-min cells */}
                    {isDayOff ? (
                      <div className="absolute inset-0 bg-hatch-dayoff flex items-center justify-center">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1C1C1C] border border-[#2A2A2A] text-[11px] text-[#8E8E93]">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          <span>day_off · недоступна весь день</span>
                        </span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-20 h-full">
                        {TIME_SLOTS.map((slot) => {
                          const isOutOfHours =
                            row.kind === 'employee' &&
                            (slot.startMin < workStartMin || slot.endMin > workEndMin);
                          const isLunch =
                            row.kind === 'employee' &&
                            lunchStartMin !== null &&
                            slot.startMin >= lunchStartMin &&
                            slot.endMin <= lunchEndMin;

                          return (
                            <div
                              key={slot.label}
                              className={`h-full border-l relative ${
                                slot.isHour ? 'border-[#2A2A2A]' : 'border-[#212124]'
                              } ${
                                isOutOfHours
                                  ? 'bg-[#121212]/90'
                                  : isLunch
                                  ? 'bg-hatch-lunch'
                                  : ''
                              }`}
                            >
                              {isLunch && slot.startMin === lunchStartMin && (
                                <span className="absolute top-1 left-1 text-[9px] uppercase tracking-wider text-[#6E6E73] pointer-events-none select-none">
                                  Обед
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Meeting Blocks */}
                    {!isDayOff &&
                      positioned.map((ev) => {
                        const durationMins = Math.max(
                          30,
                          timeToMinutes(ev.end) - timeToMinutes(ev.start)
                        );
                        const isShort = durationMins <= 30;
                        const isMedium = durationMins <= 60;
                        const startOffset =
                          Math.max(0, timeToMinutes(ev.start) - DAY_START_MIN) /
                          (DAY_END_MIN - DAY_START_MIN);
                        const durationRatio =
                          durationMins / (DAY_END_MIN - DAY_START_MIN);
                        const leftPct = startOffset * 100;
                        const widthPct = durationRatio * 100;
                        const topPx = 5 + ev.lane * 54;
                        const priorityColor =
                          PRIORITY_META[ev.priority]?.color || '#6B7280';
                        const cost = ev.isExternal
                          ? 0
                          : calculateMeetingCost(ev.participants, ev.start, ev.end);
                        const shortFormat =
                          ev.format === 'online'
                            ? 'Онл'
                            : ev.format === 'hybrid'
                            ? 'Гиб'
                            : 'Очн';

                        return (
                          <button
                            key={`${row.id}-${ev.id}`}
                            type="button"
                            onClick={() => onOpenMeeting(ev)}
                            style={{
                              left: `calc(${leftPct}% + 1.5px)`,
                              width: `calc(${widthPct}% - 3px)`,
                              top: `${topPx}px`,
                              height: '48px',
                              borderLeft: `3px solid ${
                                ev.isExternal ? '#525258' : priorityColor
                              }`,
                            }}
                            className={`absolute z-10 rounded-r-md rounded-l-[2px] border border-[#2E2E32] ${
                              isMedium ? 'px-1.5' : 'px-2'
                            } py-1 text-left transition-colors flex flex-col justify-between overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                              ev.isExternal
                                ? 'bg-[#1A1A1C] text-[#8E8E93]'
                                : ev.isNew
                                ? 'bg-[#262629] hover:bg-[#2E2E32] text-[#F5F5F5]'
                                : 'bg-[#222222] hover:bg-[#2A2A2E] text-[#F5F5F5]'
                            }`}
                            title={`${ev.title} (${ev.start}–${ev.end})${ev.isExternal ? '' : ` · ${PRIORITY_META[ev.priority]?.label || 'Без приоритета'}`}`}
                          >
                            <div className="flex items-center justify-between gap-1 min-w-0">
                              <span className="text-[11px] font-medium truncate leading-tight">
                                {isShort ? ev.id : ev.title}
                              </span>
                              {ev.isNew && (
                                <span
                                  className={
                                    isMedium
                                      ? 'w-1.5 h-1.5 rounded-full bg-white shrink-0'
                                      : 'text-[9px] px-1 rounded bg-white text-[#121212] font-semibold shrink-0'
                                  }
                                >
                                  {isMedium ? '' : 'NEW'}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-1 text-[10px] text-[#98989D] tabular-nums leading-tight">
                              {!isShort && (
                                <span className="truncate flex items-center gap-1">
                                  {!isMedium &&
                                    (ev.format === 'online' ? (
                                      <Video className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                    ) : (
                                      <Monitor className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                                    ))}
                                  <span>
                                    {ev.isExternal
                                      ? `${ev.start}`
                                      : isMedium
                                      ? shortFormat
                                      : FORMAT_LABELS[ev.format] || ev.format}
                                  </span>
                                </span>
                              )}
                              {!ev.isExternal && (
                                <span className="text-[#D1D1D6] font-medium whitespace-nowrap">
                                  {isShort
                                    ? `${(cost / 1000).toFixed(1)}k`
                                    : isMedium
                                    ? `${Math.round(cost / 100) / 10}k₽`
                                    : formatRub(cost)}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
