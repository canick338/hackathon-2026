import React, { useState } from 'react';
import { ArrowUpRight, Link2 } from 'lucide-react';
import { getCallLink, saveCallLink } from '../services/callLinks';

const primary = 'inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-[#121212] hover:bg-[#E5E5E7] cursor-pointer';
const secondary = 'inline-flex min-h-11 items-center gap-2 rounded-full border border-[#45454A] px-4 py-2.5 text-sm hover:bg-[#303030] cursor-pointer';

export function MeetingCallLink({ meetingId }) {
  const [link, setLink] = useState(() => typeof localStorage === 'undefined' ? '' : getCallLink(meetingId));
  const [draft, setDraft] = useState(link);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');

  function save(event) {
    event.preventDefault();
    try {
      const next = saveCallLink(meetingId, draft);
      setLink(next);
      setDraft(next);
      setEditing(false);
      setError('');
    } catch (saveError) {
      setError(saveError.message || 'Не удалось сохранить ссылку в браузере.');
    }
  }

  return (
    <section className="space-y-2 rounded-xl border border-[#303030] bg-[#222222] p-3.5" aria-labelledby="meeting-link-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="meeting-link-title" className="inline-flex items-center gap-2 text-sm font-medium">
          <Link2 className="size-4 text-[#A1A1A6]" aria-hidden="true" /> Ссылка на созвон
        </h3>
        {!editing && (
          <button type="button" onClick={() => setEditing(true)} className="min-h-10 px-2 text-xs text-[#D1D1D6] underline underline-offset-2 hover:text-white cursor-pointer">
            {link ? 'Изменить ссылку' : 'Добавить ссылку'}
          </button>
        )}
      </div>
      {editing ? (
        <form onSubmit={save} className="space-y-2">
          <input
            type="url"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            inputMode="url"
            autoCapitalize="none"
            autoComplete="off"
            placeholder="https://…"
            aria-label="Адрес созвона"
            className="min-h-11 w-full rounded-lg border border-[#414145] bg-[#181818] px-3 text-base"
          />
          {error && <p role="alert" className="text-xs text-amber-400">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className={secondary}>{link && !draft.trim() ? 'Удалить ссылку' : 'Сохранить ссылку'}</button>
            <button type="button" onClick={() => { setDraft(link); setError(''); setEditing(false); }} className={secondary}>Отмена</button>
          </div>
        </form>
      ) : link ? (
        <a href={link} target="_blank" rel="noopener noreferrer" className={`min-h-11 w-full justify-center sm:w-auto ${primary}`}>
          Подключиться к участникам <ArrowUpRight className="size-4" aria-hidden="true" />
        </a>
      ) : (
        <p className="text-xs leading-relaxed text-[#A1A1A6]">Добавьте ссылку на созвон, чтобы разговаривать с участниками в сервисе видеосвязи.</p>
      )}
    </section>
  );
}
