import React, { useState } from 'react';
import { Check, Sun } from 'lucide-react';
import { SERVER_MODE } from '../services/serverApi';
import { DEMO_LOGIN, signIn } from '../services/accounts';
import { ForumLogo } from './ForumLogo';

function ArchitecturalSketch() {
  return (
    <div className="relative w-full h-full flex items-end justify-center overflow-hidden select-none bg-[#121212]">
      <svg
        viewBox="0 0 640 680"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full max-w-[580px] object-contain opacity-95"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="towerFace" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F5F5F5" />
            <stop offset="100%" stopColor="#B8B8BE" />
          </linearGradient>
          <linearGradient id="towerSide" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#525258" />
            <stop offset="100%" stopColor="#1E1E22" />
          </linearGradient>
          <radialGradient id="vignette" cx="50%" cy="55%" r="55%">
            <stop offset="60%" stopColor="#121212" stopOpacity="0" />
            <stop offset="100%" stopColor="#121212" stopOpacity="1" />
          </radialGradient>
        </defs>

        {/* Left high-rise tower */}
        <g>
          {/* Main front facade */}
          <polygon points="88,125 220,75 220,620 88,620" fill="url(#towerFace)" />
          {/* Side shadowed facade */}
          <polygon points="220,75 305,120 305,620 220,620" fill="url(#towerSide)" />
          {/* Window grid rows (front) */}
          {Array.from({ length: 18 }).map((_, r) => {
            const yOffset = 140 + r * 24;
            return (
              <g key={`lt-${r}`}>
                {[0, 1, 2, 3, 4].map((c) => {
                  const x = 98 + c * 22;
                  const skewY = yOffset - c * 8;
                  return (
                    <rect
                      key={`lt-w-${r}-${c}`}
                      x={x}
                      y={skewY}
                      width="14"
                      height="14"
                      fill="#1B1B1E"
                      opacity={0.85}
                    />
                  );
                })}
                {[0, 1, 2].map((c) => {
                  const x = 230 + c * 22;
                  const skewY = 104 + r * 24 + c * 10;
                  return (
                    <rect
                      key={`lt-s-${r}-${c}`}
                      x={x}
                      y={skewY}
                      width="14"
                      height="14"
                      fill="#121214"
                      opacity={0.75}
                    />
                  );
                })}
              </g>
            );
          })}
          {/* Architectural vertical lines */}
          <line x1="220" y1="75" x2="220" y2="620" stroke="#121212" strokeWidth="2" />
        </g>

        {/* Right tall tower */}
        <g>
          <polygon points="405,105 515,65 515,620 405,620" fill="url(#towerSide)" />
          <polygon points="515,65 588,108 588,620 515,620" fill="url(#towerFace)" />
          {Array.from({ length: 20 }).map((_, r) => {
            const yBase = 120 + r * 24;
            return (
              <g key={`rt-${r}`}>
                {[0, 1, 2, 3].map((c) => (
                  <rect
                    key={`rt-s-${r}-${c}`}
                    x={415 + c * 22}
                    y={yBase - c * 7}
                    width="14"
                    height="14"
                    fill="#141416"
                    opacity={0.8}
                  />
                ))}
                {[0, 1, 2].map((c) => (
                  <rect
                    key={`rt-f-${r}-${c}`}
                    x={523 + c * 20}
                    y={92 + r * 24 + c * 10}
                    width="13"
                    height="14"
                    fill="#1F1F23"
                    opacity={0.88}
                  />
                ))}
              </g>
            );
          })}
          <line x1="515" y1="65" x2="515" y2="620" stroke="#121212" strokeWidth="2" />
        </g>

        {/* Center mid-rise connecting block */}
        <g>
          <polygon points="232,290 345,252 345,620 232,620" fill="url(#towerFace)" />
          <polygon points="345,252 465,305 465,620 345,620" fill="url(#towerSide)" />
          {/* Rooftop cornice */}
          <polygon points="228,288 345,248 469,302 465,310 345,258 232,295" fill="#F5F5F5" />
          {Array.from({ length: 12 }).map((_, r) => (
            <g key={`ct-${r}`}>
              {[0, 1, 2, 3].map((c) => (
                <rect
                  key={`ct-f-${r}-${c}`}
                  x={244 + c * 24}
                  y={308 + r * 23 - c * 7}
                  width="15"
                  height="14"
                  fill="#222226"
                  opacity={0.85}
                />
              ))}
              {[0, 1, 2, 3].map((c) => (
                <rect
                  key={`ct-s-${r}-${c}`}
                  x={355 + c * 25}
                  y={278 + r * 23 + c * 10}
                  width="16"
                  height="14"
                  fill="#141416"
                  opacity={0.85}
                />
              ))}
            </g>
          ))}
        </g>

        {/* Monochrome architectural foliage silhouettes at podium base */}
        <g opacity="0.92">
          <path
            d="M45 620 C52 578, 86 556, 118 564 C135 546, 174 550, 190 572 C214 562, 246 576, 258 598 C280 572, 326 570, 350 594 C372 566, 418 560, 442 586 C468 552, 522 554, 542 584 C568 568, 604 584, 615 620 Z"
            fill="#242428"
          />
          <path
            d="M74 620 C84 586, 118 574, 146 588 C166 568, 206 572, 224 596 C252 584, 286 592, 304 612 C330 584, 376 584, 398 606 C424 576, 474 576, 496 602 C522 582, 566 588, 582 620 Z"
            fill="#34343A"
          />
          <path
            d="M92 590 Q114 568 138 584 M162 582 Q186 562 212 582 M338 596 Q364 572 392 592 M446 588 Q476 564 504 588"
            stroke="#8E8E96"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.55"
          />
        </g>

        {/* Subtle bottom fade into #121212 */}
        <rect x="0" y="545" width="640" height="135" fill="url(#vignette)" />
        <rect
          x="0"
          y="586"
          width="640"
          height="94"
          fill="#121212"
          opacity="0.76"
        />
      </svg>

      {/* Edge blend overlay matching the reference dark framing */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 55% 48%, transparent 45%, #121212 96%), linear-gradient(to top, #121212 4%, transparent 25%), linear-gradient(to right, #121212 0%, transparent 14%)',
        }}
      />
    </div>
  );
}

export function LoginView({ onLogin }) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [lang, setLang] = useState('RU');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  const isEn = lang === 'EN';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const account = await signIn(login, password);
      if (account) onLogin(account);
      else setError('credentials');
    } catch {
      setError('unavailable');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-[#121212] text-[#F5F5F5] grid grid-cols-1 lg:grid-cols-2 relative overflow-hidden">
      {/* Top bar inside split view */}
      <div className="absolute top-0 left-0 right-0 z-20 flex items-center justify-between px-6 sm:px-10 py-6">
        <ForumLogo />

        <div className="flex items-center gap-1.5 rounded-full bg-[#1C1C1C] border border-[#2A2A2A] p-1">
          <button
            type="button"
            onClick={() => setLang('RU')}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              lang === 'RU'
                ? 'bg-[#F5F5F5] text-[#121212]'
                : 'text-[#8E8E93] hover:text-[#F5F5F5]'
            }`}
          >
            RU
          </button>
          <button
            type="button"
            onClick={() => setLang('EN')}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors cursor-pointer ${
              lang === 'EN'
                ? 'bg-[#F5F5F5] text-[#121212]'
                : 'text-[#8E8E93] hover:text-[#F5F5F5]'
            }`}
          >
            EN
          </button>
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center text-[#8E8E93]"
            aria-hidden="true"
            title="Монохромный Dark Mode"
          >
            <Sun className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>

      {/* Left 50%: Form */}
      <div className="flex flex-col justify-center items-center px-6 sm:px-12 py-24 relative z-10">
        <form onSubmit={handleSubmit} className="w-full max-w-[360px] space-y-5">
          <h1 className="text-[28px] font-semibold tracking-tight text-[#F5F5F5]">
            {isEn ? 'Sign in' : 'Вход в систему'}
          </h1>

          <div className="space-y-3">
            <label
              htmlFor="erp-login"
              className="block rounded-xl bg-[#222222] border border-[#2E2E2E] focus-within:border-[#6E6E74] px-4 py-2.5 transition-colors"
            >
              <span className="block text-[11px] text-[#98989D] leading-tight">
                {isEn ? 'Login' : 'Логин'}
              </span>
              <input
                id="erp-login"
                type="text"
                value={login}
                onChange={(e) => setLogin(e.target.value)}
                autoComplete="username"
                required
                className="w-full bg-transparent text-[14px] text-[#F5F5F5] pt-0.5 focus:outline-none"
              />
            </label>

            <label
              htmlFor="erp-password"
              className="block rounded-xl bg-[#222222] border border-[#2E2E2E] focus-within:border-[#6E6E74] px-4 py-2.5 transition-colors"
            >
              <span className="block text-[11px] text-[#98989D] leading-tight">
                {isEn ? 'Password' : 'Пароль'}
              </span>
              <input
                id="erp-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
                className="w-full bg-transparent text-[14px] text-[#F5F5F5] pt-0.5 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex items-center justify-between text-xs pt-0.5">
            <label className="inline-flex items-center gap-2.5 cursor-pointer select-none text-[#D1D1D6] hover:text-white">
              <button
                type="button"
                role="checkbox"
                aria-checked={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
                className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors cursor-pointer ${
                  showPassword
                    ? 'bg-white border-white text-[#121212]'
                    : 'bg-[#222222] border-[#444448] text-transparent'
                }`}
                aria-label={isEn ? 'Show password' : 'Показать пароль'}
              >
                <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
              </button>
              <span>{isEn ? 'Show password' : 'Показать пароль'}</span>
            </label>

            {!SERVER_MODE && <button
              type="button"
              disabled={pending}
              onClick={() => {
                setLogin(DEMO_LOGIN.login);
                setPassword(DEMO_LOGIN.password);
                setError(null);
              }}
              className="text-[#A1A1A6] hover:text-[#F5F5F5] transition-colors cursor-pointer"
            >
              {isEn ? 'Fill demo credentials' : 'Подставить демо-доступ'}
            </button>}
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-400">
              {error === 'credentials'
                ? (isEn ? 'Incorrect login or password.' : 'Неверный логин или пароль.')
                : (isEn ? 'Sign-in unavailable. Open the demo via localhost or HTTPS.' : 'Вход недоступен. Проверьте подключение к серверу.')}
            </p>
          )}

          <button
            type="submit"
            disabled={pending}
            className="disabled:opacity-60 w-full h-12 rounded-full bg-white text-[#121212] text-[14px] font-medium hover:bg-[#E5E5E7] active:scale-[0.99] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#121212]"
          >
            {pending ? (isEn ? 'Signing in…' : 'Входим…') : (isEn ? 'Sign in' : 'Войти')}
          </button>
        </form>
      </div>

      {/* Right 50%: Monochrome architectural illustration */}
      <div className="hidden lg:block relative h-full min-h-[600px] border-l border-[#1E1E1E]">
        <ArchitecturalSketch />
      </div>
    </div>
  );
}
