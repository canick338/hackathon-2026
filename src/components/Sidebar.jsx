import React, { useState } from 'react';
import {
  Home,
  Sparkles,
  Calendar,
  BarChart3,
  FileVideo,
  ShieldCheck,
  CheckSquare,
  ListChecks,
  Building2,
  Users,
  Wallet,
  Settings,
  HelpCircle,
  ChevronDown,
  ChevronRight,
  PanelLeft,
} from 'lucide-react';
import { ForumLogo } from './ForumLogo';

export function Sidebar({
  activeSection,
  canManageAccounts,
  onSelectSection,
  rooms,
  employees,
  selectedFilter,
  onSelectFilter,
  unresolvedCount,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) {
  const [roomsOpen, setRoomsOpen] = useState(true);
  const [employeesOpen, setEmployeesOpen] = useState(true);

  const primaryNav = [
    { id: 'home', label: 'Главная', icon: Home },
    { id: 'ai', label: 'ИИ-Ассистент', icon: Sparkles },
    { id: 'calendar', label: 'Календарь', icon: Calendar },
    { id: 'planner', label: 'Умный планировщик', icon: ListChecks },
    {
      id: 'requests',
      label: 'Заявки',
      icon: CheckSquare,
      badge: unresolvedCount,
    },
    { id: 'analytics', label: 'Аналитика', icon: BarChart3 },
    { id: 'recordings', label: 'Записи встреч', icon: FileVideo },
    ...(canManageAccounts ? [{ id: 'admin', label: 'Управление доступом', icon: ShieldCheck }] : []),
  ];

  const handleNavClick = (id) => {
    onSelectSection(id);
    if (onCloseMobile) onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 flex flex-col bg-[#121212] border-r border-[#2A2A2A] transition-[width] duration-200 shrink-0 ${
          collapsed ? 'w-[64px]' : 'w-[220px]'
        } ${
          mobileOpen
            ? 'translate-x-0 visible pointer-events-auto'
            : '-translate-x-full invisible pointer-events-none lg:visible lg:pointer-events-auto lg:translate-x-0'
        }`}
        aria-label="Боковая навигация ERP"
      >
        {/* Top Brand Row */}
        <div className="h-11 px-3.5 flex items-center justify-between border-b border-[#2A2A2A] shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('calendar')}
            className="cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/50 rounded"
            title="ФОРУМ ERP"
          >
            <ForumLogo compact={collapsed} />
          </button>

          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-md text-[#8E8E93] hover:text-[#F5F5F5] hover:bg-[#222222] transition-colors cursor-pointer"
            aria-label={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
            title={collapsed ? 'Развернуть меню' : 'Свернуть меню'}
          >
            <PanelLeft className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto py-3 px-2.5 space-y-5">
          <nav className="space-y-0.5" aria-label="Основные разделы">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id && !selectedFilter;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectFilter(null);
                    handleNavClick(item.id);
                  }}
                  title={collapsed ? item.label : undefined}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-[13px] transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#2C2C2C] text-[#F5F5F5] font-medium'
                      : 'text-[#A1A1A6] hover:bg-[#1E1E1E] hover:text-[#F5F5F5]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      className="ml-2 px-1.5 py-0.5 rounded-full text-[11px] leading-none font-medium tabular-nums bg-[#2A2A2A] text-[#F5F5F5] border border-[#3A3A3D]"
                      aria-label={`Активных конфликтов: ${item.badge}`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Working Systems Section */}
          <div>
            {!collapsed && (
              <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#6E6E73]">
                Рабочие системы
              </div>
            )}

            <div className="space-y-1">
              {/* Переговорные R1-R4 */}
              <div>
                <button
                  type="button"
                  onClick={() => {
                    if (collapsed) {
                      onSelectFilter(null);
                      handleNavClick('calendar');
                    } else {
                      setRoomsOpen((v) => !v);
                    }
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] text-[#C7C7CC] hover:bg-[#1E1E1E] hover:text-[#F5F5F5] transition-colors cursor-pointer"
                  aria-expanded={roomsOpen}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Building2 className="w-4 h-4 shrink-0 text-[#8E8E93]" aria-hidden="true" />
                    {!collapsed && <span className="truncate">Переговорные</span>}
                  </span>
                  {!collapsed &&
                    (roomsOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#8E8E93]" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[#8E8E93]" aria-hidden="true" />
                    ))}
                </button>

                {!collapsed && roomsOpen && (
                  <div className="mt-0.5 pl-4 space-y-0.5">
                    {rooms.map((room) => {
                      const isSelected =
                        selectedFilter?.type === 'room' && selectedFilter.id === room.id;
                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => {
                            onSelectSection('calendar');
                            onSelectFilter(
                              isSelected ? null : { type: 'room', id: room.id, label: room.name }
                            );
                            if (onCloseMobile) onCloseMobile();
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12px] transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#2C2C2C] text-[#F5F5F5] font-medium'
                              : 'text-[#8E8E93] hover:bg-[#1E1E1E] hover:text-[#F5F5F5]'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span className="w-1 h-1 rounded-full bg-current shrink-0" />
                            <span className="truncate">{room.name.replace('Переговорная ', '')}</span>
                          </span>
                          <span className="text-[11px] tabular-nums text-[#6E6E73] ml-1 shrink-0">
                            {room.id}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Сотрудники E1-E8 */}
              <div>
                <button
                  type="button"
                  onClick={() => {
                    if (collapsed) {
                      onSelectFilter(null);
                      handleNavClick('calendar');
                    } else {
                      setEmployeesOpen((v) => !v);
                    }
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] text-[#C7C7CC] hover:bg-[#1E1E1E] hover:text-[#F5F5F5] transition-colors cursor-pointer"
                  aria-expanded={employeesOpen}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Users className="w-4 h-4 shrink-0 text-[#8E8E93]" aria-hidden="true" />
                    {!collapsed && <span className="truncate">Сотрудники</span>}
                  </span>
                  {!collapsed &&
                    (employeesOpen ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#8E8E93]" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-[#8E8E93]" aria-hidden="true" />
                    ))}
                </button>

                {!collapsed && employeesOpen && (
                  <div className="mt-0.5 pl-4 space-y-0.5">
                    {employees.map((emp) => {
                      const isSelected =
                        selectedFilter?.type === 'employee' && selectedFilter.id === emp.id;
                      const shortName = `${emp.name.split(' ')[0]} ${emp.name.split(' ')[1]?.[0] || ''}.`;
                      return (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => {
                            onSelectSection('calendar');
                            onSelectFilter(
                              isSelected ? null : { type: 'employee', id: emp.id, label: emp.name }
                            );
                            if (onCloseMobile) onCloseMobile();
                          }}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[12px] transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#2C2C2C] text-[#F5F5F5] font-medium'
                              : 'text-[#8E8E93] hover:bg-[#1E1E1E] hover:text-[#F5F5F5]'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                emp.mode === 'day_off'
                                  ? 'bg-[#EF4444]/70'
                                  : emp.mode === 'remote'
                                  ? 'bg-[#3B82F6]/80'
                                  : 'bg-[#6E6E73]'
                              }`}
                            />
                            <span className="truncate">{shortName}</span>
                          </span>
                          <span className="text-[11px] tabular-nums text-[#6E6E73] ml-1 shrink-0">
                            {emp.id}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Финансы и ФОТ */}
              <button
                type="button"
                onClick={() => {
                  onSelectFilter(null);
                  handleNavClick('finance');
                }}
                title={collapsed ? 'Финансы и ФОТ' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer ${
                  activeSection === 'finance'
                    ? 'bg-[#2C2C2C] text-[#F5F5F5] font-medium'
                    : 'text-[#A1A1A6] hover:bg-[#1E1E1E] hover:text-[#F5F5F5]'
                }`}
              >
                <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
                {!collapsed && <span className="truncate">Финансы и ФОТ</span>}
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Footer Links */}
        <div className="p-2.5 border-t border-[#2A2A2A] space-y-0.5 shrink-0">
          <button
            type="button"
            onClick={() => handleNavClick('settings')}
            title={collapsed ? 'Настройки' : undefined}
            className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer ${
              activeSection === 'settings'
                ? 'bg-[#2C2C2C] text-[#F5F5F5] font-medium'
                : 'text-[#8E8E93] hover:bg-[#1E1E1E] hover:text-[#F5F5F5]'
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Настройки</span>}
          </button>
          <button
            type="button"
            onClick={() => handleNavClick('support')}
            title={collapsed ? 'Поддержка' : undefined}
            className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer ${
              activeSection === 'support'
                ? 'bg-[#2C2C2C] text-[#F5F5F5] font-medium'
                : 'text-[#8E8E93] hover:bg-[#1E1E1E] hover:text-[#F5F5F5]'
            }`}
          >
            <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Поддержка</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
