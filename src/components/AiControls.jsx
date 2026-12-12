import React, { useState } from 'react';
import { Sparkles, Send, CheckCircle2, ArrowRight, ListChecks } from 'lucide-react';
import { FORMAT_LABELS, PRIORITY_META } from '../services/api';

export function AiControls({
  inputRef,
  onSubmitAiRequest,
  lastParsedRequest,
  meetingAnswer,
  onOpenMeetingReport,
  onOpenPlanner,
}) {
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (pending || !text.trim()) return;
    setPending(true);
    setError('');
    try {
      await onSubmitAiRequest(text.trim());
      setText('');
    } catch (failure) {
      setError(failure.name === 'TimeoutError' ? 'ИИ не ответил вовремя. Запрос сохранён в поле.' : failure.message);
    } finally {
      setPending(false);
    }
  };

  const quickFill = (sample) => {
    setText(sample);
    if (inputRef?.current) {
      inputRef.current.focus();
    }
  };

  return (
    <section className="space-y-2.5" aria-label="ИИ-запрос и рекомендации">
      {/* AI Request Bar */}
      <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] p-3">
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 flex items-center bg-[#181818] border border-[#2E2E2E] focus-within:border-[#6E6E74] rounded-xl px-3 py-2 transition-colors">
            <Sparkles className="w-4 h-4 text-[#98989D] shrink-0 mr-2.5" aria-hidden="true" />
            <label htmlFor="ai-request-input" className="sr-only">
              Опишите встречу или задайте вопрос
            </label>
            <input
              ref={inputRef}
              id="ai-request-input"
              type="text"
              value={text}
              maxLength={600}
              onChange={(e) => setText(e.target.value)}
              placeholder="Опишите новую встречу или спросите, что было на прошедшей…"
              className="w-full bg-transparent text-[13px] text-[#F5F5F5] placeholder:text-[#78787D] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={pending || !text.trim()}
            className="disabled:opacity-50 inline-flex items-center justify-center gap-2 px-5 h-10 rounded-full bg-white text-[#121212] text-[13px] font-medium hover:bg-[#E5E5E7] active:scale-[0.99] transition-all shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <span>{pending ? 'Разбираем…' : 'Отправить'}</span>
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </form>

        {error && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <p role="alert" className="text-amber-300">{error}</p>
            <button type="button" onClick={onOpenPlanner} className="underline underline-offset-2 cursor-pointer">Открыть планировщик</button>
          </div>
        )}
        {meetingAnswer && (
          <div className="mt-2 space-y-2 rounded-lg border border-[#414145] bg-[#181818] px-3 py-2.5 text-sm" role="status">
            <p className="whitespace-pre-wrap">{meetingAnswer.text}</p>
            {meetingAnswer.note && <p className="text-xs text-[#A1A1A6]">{meetingAnswer.note}</p>}
            {meetingAnswer.meetingId && (
              <button type="button" onClick={() => onOpenMeetingReport(meetingAnswer.meetingId)} className="text-xs underline underline-offset-2 cursor-pointer">
                Открыть запись и протокол
              </button>
            )}
          </div>
        )}
        {/* Quick examples + Parsed Tags Result */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          {!lastParsedRequest ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#8E8E93]">
              <span>Примеры:</span>
              <button
                type="button"
                onClick={() => quickFill('Срочный разбор падения API с E1, E2, E5 на 30 мин')}
                className="px-2 py-0.5 rounded-md bg-[#181818] border border-[#2E2E2E] text-[#C7C7CC] hover:text-white hover:border-[#444448] transition-colors cursor-pointer"
              >
                Инцидент API · 30 мин
              </button>
              <button
                type="button"
                onClick={() => quickFill('Хотфикс авторизации в онлайне на 30 мин с тимлидом и DevOps')}
                className="px-2 py-0.5 rounded-md bg-[#181818] border border-[#2E2E2E] text-[#C7C7CC] hover:text-white hover:border-[#444448] transition-colors cursor-pointer"
              >
                Хотфикс авторизации
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 text-[#D1D1D6] font-medium">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>{lastParsedRequest.title}</span>
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                  PRIORITY_META[lastParsedRequest.priority]?.badgeBg
                }`}
              >
                [{PRIORITY_META[lastParsedRequest.priority]?.label}]
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#181818] border border-[#2E2E2E] text-[#D1D1D6] text-[11px] tabular-nums">
                [{lastParsedRequest.duration_min} мин]
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#181818] border border-[#2E2E2E] text-[#D1D1D6] text-[11px]">
                [{FORMAT_LABELS[lastParsedRequest.format] || lastParsedRequest.format}]
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#181818] border border-[#2E2E2E] text-[#98989D] text-[11px] tabular-nums">
                {lastParsedRequest.required_participants.join(', ')}
              </span>
              <span className="text-[11px] text-[#98989D] flex items-center gap-1">
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
                {lastParsedRequest.ai_comment}
              </span>
            </div>
          )}
        </div>
      </div>


      <div className="rounded-xl bg-[#222222] border border-[#2A2A2A] px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#181818] border border-[#2E2E2E] flex items-center justify-center shrink-0 mt-0.5">
            <ListChecks className="w-3.5 h-3.5 text-[#F5F5F5]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[#98989D] mb-0.5">
              Умный планировщик
            </div>
            <p className="text-[13px] text-[#F5F5F5] leading-snug">
              Сравните варианты расписания и проверьте условия заявок перед размещением.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenPlanner}
          className="px-4 h-9 rounded-full bg-white text-[#121212] hover:bg-[#E5E5E7] text-[12px] font-medium transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
        >
          Открыть варианты
        </button>
      </div>
    </section>
  );
}
