import React, { useEffect, useState } from 'react';
import {
  Calendar,
  AlertTriangle,
  Plus,
  LayoutGrid,
  Bell,
  CheckSquare,
  Sun,
  X,
  Menu,
  LogOut,
  Sparkles,
  Wallet,
  BarChart3,
  ListChecks,
  FileVideo,
  ShieldCheck,
} from 'lucide-react';

const clockFormat = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

function LocalClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  return (
    <time dateTime={now.toISOString()} title="Текущее время устройства" className="text-[11px] font-medium tabular-nums text-[#F5F5F5] sm:text-xs">
      {clockFormat.format(now)}
    </time>
  );
}

export function TopBar({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onAddTab,
  onResetFilters,
  onOpenMobileSidebar,
  notifications,
  onLogout,
  user,
}) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);

  const roleLabel = user.role === 'manager' ? 'Руководитель' : 'Пользователь';
  const initials = user.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

  const renderTabIcon = (type) => {
    if (type === 'planner') return <ListChecks className="size-3.5 shrink-0 text-[#8E8E93]" aria-hidden="true" />;
    if (type === 'recordings') return <FileVideo className="size-3.5 shrink-0 text-[#8E8E93]" aria-hidden="true" />;
    if (type === 'analytics') return <BarChart3 className="w-3.5 h-3.5 text-[#8E8E93] shrink-0" aria-hidden="true" />;
    if (type === 'admin') return <ShieldCheck className="w-3.5 h-3.5 text-[#8E8E93] shrink-0" aria-hidden="true" />;
    if (type === 'conflict') return <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />;
    if (type === 'ai') return <Sparkles className="w-3.5 h-3.5 text-[#F5F5F5] shrink-0" aria-hidden="true" />;
    if (type === 'finance') return <Wallet className="w-3.5 h-3.5 text-[#8E8E93] shrink-0" aria-hidden="true" />;
    return <Calendar className="w-3.5 h-3.5 text-[#8E8E93] shrink-0" aria-hidden="true" />;
  };

  return (
    <header className="h-12 sm:h-11 bg-[#121212] border-b border-[#2A2A2A] flex items-center justify-between px-2.5 sm:px-4 shrink-0 relative z-30">
      {/* Left: mobile menu trigger + browser-style ERP tabs */}
      <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="lg:hidden inline-flex items-center justify-center size-11 sm:size-8 rounded-md text-[#8E8E93] hover:text-[#F5F5F5] hover:bg-[#222222] shrink-0 cursor-pointer"
          aria-label="Открыть меню"
        >
          <Menu className="w-4 h-4" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-1 min-w-0" role="tablist" aria-label="Открытые вкладки">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                className={`group flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-lg text-[12px] border transition-colors shrink-0 max-w-[200px] ${
                  isActive
                    ? 'bg-[#222222] border-[#323236] text-[#F5F5F5] font-medium'
                    : 'bg-transparent border-transparent text-[#8E8E93] hover:bg-[#1C1C1C] hover:text-[#D1D1D6]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectTab(tab)}
                  className="flex items-center gap-1.5 min-w-0 cursor-pointer focus-visible:outline-none"
                >
                  {renderTabIcon(tab.type)}
                  <span className="truncate">{tab.title}</span>
                </button>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onCloseTab(tab.id);
                    }}
                    className="w-4 h-4 rounded flex items-center justify-center text-[#6E6E73] hover:text-[#F5F5F5] hover:bg-[#2C2C2C] cursor-pointer"
                    aria-label={`Закрыть вкладку ${tab.title}`}
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onAddTab}
          className="w-7 h-7 rounded-md flex items-center justify-center text-[#8E8E93] hover:text-[#F5F5F5] hover:bg-[#222222] transition-colors shrink-0 cursor-pointer"
          aria-label="Новая вкладка / заявка"
          title="Новая заявка ИИ"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onResetFilters}
          className="hidden sm:inline-flex w-7 h-7 rounded-md items-center justify-center text-[#8E8E93] hover:text-[#F5F5F5] hover:bg-[#222222] transition-colors shrink-0 cursor-pointer"
          aria-label="Сбросить фильтры и показать расписание"
          title="Общий вид расписания"
        >
          <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Right: status cluster */}
      <div className="flex items-center gap-2 sm:gap-3 pl-3 shrink-0">
        <LocalClock />

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setNotifOpen((v) => !v);
              setUserOpen(false);
            }}
            className="relative w-7 h-7 rounded-md flex items-center justify-center text-[#8E8E93] hover:text-[#F5F5F5] hover:bg-[#222222] transition-colors cursor-pointer"
            aria-label="Уведомления"
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            {notifications.length > 0 && (
              <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-white" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 rounded-xl bg-[#1C1C1C] border border-[#2E2E2E] p-3 z-50">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#2A2A2A]">
                <span className="text-xs font-medium text-[#F5F5F5]">Журнал планировщика</span>
                <span className="text-[11px] text-[#8E8E93] tabular-nums">
                  {notifications.length} событий
                </span>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {notifications.map((note, idx) => (
                  <div
                    key={idx}
                    className="text-xs text-[#D1D1D6] bg-[#222222] border border-[#2A2A2A] rounded-lg p-2.5 leading-relaxed"
                  >
                    {note}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onResetFilters}
          className="hidden sm:inline-flex w-7 h-7 rounded-md items-center justify-center text-[#8E8E93] hover:text-[#F5F5F5] hover:bg-[#222222] transition-colors cursor-pointer"
          aria-label="Показать задачи и конфликты"
          title="Расписание и конфликты"
        >
          <CheckSquare className="w-4 h-4" aria-hidden="true" />
        </button>

        <span className="hidden sm:inline-flex text-[11px] font-medium text-[#8E8E93] px-1.5 py-0.5 rounded bg-[#1C1C1C] border border-[#2A2A2A] select-none">
          RU
        </span>

        <span
          className="hidden sm:inline-flex w-7 h-7 rounded-md items-center justify-center text-[#8E8E93]"
          title="Enterprise Dark Mode"
          aria-hidden="true"
        >
          <Sun className="w-4 h-4" />
        </span>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setUserOpen((v) => !v);
              setNotifOpen(false);
            }}
            className="relative flex items-center justify-center w-7 h-7 rounded-full bg-[#242424] border border-[#343438] text-[11px] font-semibold text-[#F5F5F5] hover:border-[#6E6E74] transition-colors cursor-pointer"
            aria-label={`Профиль пользователя ${user.name}`}
            aria-expanded={userOpen}
            title={`${user.login} · ${user.name}`}
          >
            {initials}
            <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 border border-[#121212]" />
          </button>

          {userOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-xl bg-[#1C1C1C] border border-[#2E2E2E] p-2 z-50">
              <div className="px-2.5 py-2 border-b border-[#2A2A2A] mb-1">
                <div className="break-words text-xs font-medium text-[#F5F5F5]">{user.name}</div>
                <div className="break-words text-[11px] text-[#8E8E93]">{user.login} · {roleLabel}</div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-[#D1D1D6] hover:bg-[#2C2C2C] hover:text-white transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Выйти на экран входа</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
