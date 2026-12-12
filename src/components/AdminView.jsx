import React, { useEffect, useState } from 'react';
import { ShieldCheck, UserPlus } from 'lucide-react';
import { issueAccount, listAccounts } from '../services/accounts';

const fieldClass = 'w-full rounded-lg border border-[#38383C] bg-[#181818] px-3 py-2 text-sm text-[#F5F5F5] focus-visible:outline focus-visible:outline-white/60';

export function AdminView() {
  const [accounts, setAccounts] = useState([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    listAccounts().then((items) => { if (active) setAccounts(items); })
      .catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setPending(true);
    setError('');
    setNotice('');
    try {
      const account = await issueAccount(values);
      setAccounts(await listAccounts());
      form.reset();
      setNotice(`Учётная запись ${account.login} создана. Передайте сотруднику логин и пароль.`);
    } catch (issueError) {
      setError(issueError.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-4">
      <header className="py-2">
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <ShieldCheck className="size-5 text-[#A1A1A6]" aria-hidden="true" />
          Управление доступом
        </h1>
        <p className="mt-1 text-sm text-[#A1A1A6]">Руководитель выдаёт сотрудникам учётные записи для входа в ERP.</p>
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(260px,1fr)_minmax(0,1.4fr)]">
        <form onSubmit={handleSubmit} className="rounded-xl border border-[#2A2A2A] bg-[#222222] p-4 space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <UserPlus className="size-4 text-[#A1A1A6]" aria-hidden="true" />
            Выдать аккаунт
          </h2>
          <fieldset disabled={pending} className="space-y-3">
            <label className="block space-y-1 text-xs text-[#A1A1A6]">
              <span>Имя сотрудника</span>
              <input name="name" required maxLength={100} className={fieldClass} autoComplete="off" />
            </label>
            <label className="block space-y-1 text-xs text-[#A1A1A6]">
              <span>Логин</span>
              <input name="login" required minLength={3} maxLength={48} className={fieldClass} autoComplete="off" />
            </label>
            <label className="block space-y-1 text-xs text-[#A1A1A6]">
              <span>Пароль · от 8 символов</span>
              <input name="password" type="password" required minLength={8} maxLength={128} className={fieldClass} autoComplete="new-password" />
            </label>
            <button type="submit" className="rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#121212] hover:bg-[#E5E5E7] cursor-pointer disabled:opacity-60">
              {pending ? 'Создаём…' : 'Создать аккаунт'}
            </button>
          </fieldset>
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          {notice && <p role="status" className="text-xs text-emerald-400">{notice}</p>}
        </form>

        <div className="rounded-xl border border-[#2A2A2A] bg-[#222222]">
          <h2 className="border-b border-[#333333] px-4 py-3 text-sm font-semibold">Учётные записи · {accounts.length}</h2>
          <ul className="divide-y divide-[#333333]">
            {accounts.map((account) => (
              <li key={account.login} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0 break-words">
                  <div className="text-sm">{account.name}</div>
                  <div className="mt-0.5 text-xs text-[#A1A1A6]">{account.login}</div>
                </div>
                <span className="rounded-md border border-[#414145] px-2 py-1 text-[11px] text-[#D1D1D6]">
                  {account.role === 'manager' ? 'Руководитель' : 'Пользователь'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
