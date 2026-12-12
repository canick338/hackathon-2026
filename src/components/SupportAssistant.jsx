import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Bot, RotateCcw, Send } from 'lucide-react';
import { SERVER_MODE } from '../services/serverApi';
import { askSupport, SUPPORT_TOPICS } from '../services/support';

const suggestions = SUPPORT_TOPICS.filter((topic) => ['recordings', 'tasks', 'conflicts', 'access'].includes(topic.id));

export function SupportAssistant({ active, canManageAccounts, onNavigate, onOpenMeetingReport }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const historyRef = useRef(null);
  const inputRef = useRef(null);
  const sequenceRef = useRef(0);

  useEffect(() => {
    if (active && historyRef.current) historyRef.current.scrollTop = historyRef.current.scrollHeight;
  }, [active, messages, pending]);

  async function submit(text) {
    const question = text.trim();
    if (!question || pending) return;
    const id = ++sequenceRef.current;
    const previousTopicId = messages.findLast((message) => message.topicId)?.topicId;
    setMessages((previous) => [...previous, { id: `question-${id}`, role: 'user', text: question }]);
    setDraft('');
    setPending(true);
    try {
      const reply = await askSupport(question, { canManageAccounts, previousTopicId });
      setMessages((previous) => [...previous, { ...reply, id: `answer-${id}`, role: 'assistant' }]);
    } catch {
      setMessages((previous) => [...previous, {
        id: `answer-${id}`,
        role: 'assistant',
        text: 'Сейчас не удалось получить ответ. Отправьте вопрос ещё раз.',
      }]);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="max-w-4xl rounded-xl border border-[#303030] bg-[#222222]" aria-labelledby="support-chat-title">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#333333] p-4">
        <div>
          <h1 id="support-chat-title" className="flex items-center gap-2 text-base font-semibold">
            <Bot className="size-5 text-[#A1A1A6]" aria-hidden="true" />
            ИИ-помощник
          </h1>
          <p className="mt-0.5 text-xs text-[#A1A1A6]">{SERVER_MODE ? 'DeepSeek анализирует расписание, задачи и сохранённые итоги встреч.' : 'Отвечает по локальной справке ФОРУМ ERP.'}</p>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setMessages([]);
              setDraft('');
              inputRef.current?.focus();
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#45454A] px-3 py-1.5 text-xs hover:bg-[#303030] disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" /> Новый диалог
          </button>
        )}
      </header>

      <div ref={historyRef} role="log" aria-label="История чата поддержки" className="max-h-[52dvh] min-h-28 space-y-3 overflow-y-auto px-4 py-4">
        <p className="max-w-[650px] rounded-xl border border-[#383838] bg-[#1C1C1C] px-3.5 py-2.5 text-sm leading-relaxed text-[#D1D1D6]">
          Спросите, какую стратегию расписания выбрать, что решили на встрече или как работать в ФОРУМ ERP.
        </p>
        {messages.map((message) => (
          <div
            key={message.id}
            className={`w-fit max-w-[min(90%,650px)] space-y-2 rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed ${message.role === 'user' ? 'ml-auto border-[#4A4A4D] bg-[#343436]' : 'border-[#383838] bg-[#1C1C1C] text-[#D1D1D6]'}`}
          >
            <span className="sr-only">{message.role === 'user' ? 'Вы' : 'Поддержка'}</span>
            <p className="whitespace-pre-wrap break-words">{message.text}</p>
            {message.note && <p className="text-xs text-[#A1A1A6]">{message.note}</p>}
            {message.meetingId && (
              <button type="button" onClick={() => onOpenMeetingReport(message.meetingId)} className="font-medium text-[#F5F5F5] underline underline-offset-2 cursor-pointer">
                Открыть запись и протокол
              </button>
            )}
            {message.link && (
              <button
                type="button"
                onClick={() => onNavigate(message.link.section)}
                className="inline-flex items-center gap-1 font-medium text-[#F5F5F5] underline decoration-[#67676D] underline-offset-2 hover:decoration-white cursor-pointer"
              >
                {message.link.label}<ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
        {pending && <p className="text-xs text-[#A1A1A6]">Ищу ответ…</p>}
      </div>

      <div className="space-y-3 border-t border-[#333333] p-4">
        <div className="flex flex-wrap gap-2" aria-label="Частые вопросы" role="group">
          {suggestions.map((topic) => (
            <button
              key={topic.id}
              type="button"
              disabled={pending}
              onClick={() => submit(topic.prompt)}
              className="rounded-full border border-[#414145] bg-[#1C1C1C] px-3 py-1.5 text-left text-xs text-[#D1D1D6] hover:bg-[#303030] hover:text-white disabled:opacity-50 cursor-pointer"
            >
              {topic.prompt}
            </button>
          ))}
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit(draft);
          }}
        >
          <label className="min-w-0 flex-1">
            <span className="sr-only">Вопрос поддержке</span>
            <input
              ref={inputRef}
              type="text"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={600}
              placeholder="Напишите вопрос…"
              className="w-full rounded-lg border border-[#414145] bg-[#181818] px-3 py-2.5 text-sm focus-visible:outline focus-visible:outline-white/60"
            />
          </label>
          <button
            type="submit"
            disabled={!draft.trim() || pending}
            aria-label="Отправить вопрос"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-2.5 text-sm font-semibold text-[#121212] hover:bg-[#E5E5E7] disabled:opacity-50 cursor-pointer"
          >
            <Send className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Отправить</span>
          </button>
        </form>
      </div>
    </section>
  );
}
