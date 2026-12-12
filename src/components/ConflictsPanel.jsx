import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MessageSquareText,
  Copy,
  Check,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import { PRIORITY_META } from '../services/api';

export function ConflictsPanel({
  conflicts,
  focusedConflictId,
  onSelectConflict,
  onApplyCompromise,
  diplomatMessage,
}) {
  const [copied, setCopied] = useState(false);

  const unresolved = conflicts.filter((c) => !c.resolved);
  const resolved = conflicts.filter((c) => c.resolved);

  const handleCopy = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(diplomatMessage).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <aside
      className="flex flex-col gap-3 min-w-0"
      aria-label="Панель конфликтов и AI-дипломат"
    >
      {/* Conflicts Card Container */}
      <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#2A2A2A]">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className={`w-4 h-4 ${
                unresolved.length > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
              aria-hidden="true"
            />
            <h2 className="text-[13px] font-semibold text-[#F5F5F5]">
              Заявки и компромиссы
            </h2>
          </div>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium tabular-nums bg-[#181818] border border-[#2E2E2E] text-[#D1D1D6]">
            {unresolved.length} активн.
          </span>
        </div>

        {/* Active Conflicts */}
        {unresolved.length === 0 ? (
          <div className="rounded-xl bg-[#181818] border border-[#2A2A2A] p-4 text-center space-y-1.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 mx-auto" aria-hidden="true" />
            <div className="text-[13px] font-medium text-[#F5F5F5]">
              Все заявки размещены
            </div>
            <p className="text-[11px] text-[#8E8E93]">
              Изменения расписания появятся в блоке ниже.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {unresolved.map((conflict) => {
              const pMeta = PRIORITY_META[conflict.priority];
              const isFocused = focusedConflictId === conflict.id;
              return (
                <div
                  key={conflict.id}
                  onClick={() => onSelectConflict?.(conflict.id)}
                  className={`rounded-xl bg-[#181818] border p-3 space-y-2.5 transition-colors ${
                    isFocused
                      ? 'border-[#F5F5F5]/60'
                      : 'border-[#2A2A2A] hover:border-[#3A3A3E]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="font-mono-tabular text-[11px] font-medium text-[#F5F5F5]">
                          {conflict.requestId}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${pMeta?.badgeBg}`}
                        >
                          {pMeta?.label}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] text-[#8E8E93] tabular-nums">
                          <Clock className="w-2.5 h-2.5" aria-hidden="true" />
                          {conflict.duration_min} мин
                        </span>
                      </div>
                      <h3 className="text-[13px] font-medium text-[#F5F5F5] leading-snug">
                        {conflict.title}
                      </h3>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#98989D] leading-relaxed bg-[#222222] border border-[#2A2A2A] rounded-lg px-2.5 py-1.5">
                    {conflict.reason}
                  </p>

                  <div className="space-y-1.5">
                    {conflict.options.length === 0 && <p className="px-1 text-xs text-[#A1A1A6]">Подходящих вариантов на этот день нет.</p>}
                    {conflict.options.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onApplyCompromise(conflict.requestId, opt.id);
                        }}
                        className="w-full text-left rounded-lg bg-[#222222] hover:bg-[#2C2C2C] border border-[#2E2E32] hover:border-[#4A4A50] px-2.5 py-2 transition-colors group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12px] font-medium text-[#F5F5F5]">
                            {opt.label}
                          </span>
                          <ArrowUpRight
                            className="w-3.5 h-3.5 text-[#8E8E93] group-hover:text-white shrink-0 transition-colors"
                            aria-hidden="true"
                          />
                        </div>
                        {opt.sublabel && (
                          <div className="text-[10px] text-[#8E8E93] mt-0.5">
                            {opt.sublabel}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Resolved Summary */}
        {resolved.length > 0 && (
          <div className="pt-2 border-t border-[#2A2A2A] space-y-1.5">
            <div className="text-[11px] font-medium text-[#8E8E93]">
              Решено ({resolved.length})
            </div>
            {resolved.map((c) => (
              <div
                key={c.id}
                className="flex items-start gap-2 rounded-lg bg-[#181818] border border-[#262629] px-2.5 py-2 text-[11px]"
              >
                <CheckCircle2
                  className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-[#D1D1D6] font-medium truncate">
                    {c.requestId} · {c.title}
                  </div>
                  <div className="text-[#8E8E93] truncate">{c.resolvedLabel}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* AI Diplomat Block */}
      <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-[#F5F5F5]" aria-hidden="true" />
            <h2 className="text-[13px] font-semibold text-[#F5F5F5]">AI-дипломат</h2>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#181818] hover:bg-[#2C2C2C] border border-[#2E2E32] text-[11px] text-[#D1D1D6] transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                <span>Скопировано</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Копировать</span>
              </>
            )}
          </button>
        </div>

        <p className="text-[11px] text-[#8E8E93]">
          Текст уведомления коллеге при изменении или переносе слота:
        </p>

        <div className="rounded-xl bg-[#181818] border border-[#2A2A2A] p-3 text-[12px] text-[#E5E5E7] leading-relaxed">
          {diplomatMessage}
        </div>
      </div>
    </aside>
  );
}
