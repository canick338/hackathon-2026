import { apiRequest, SERVER_MODE } from './serverApi';

const ACCOUNTS_KEY = 'forum-erp.accounts.v1';
const SESSION_KEY = 'forum-erp.session.v1';

const manager = { login: 'Alexander.Erpulyov', name: 'Alexander Erpulyov', role: 'manager' };
export const DEMO_LOGIN = { login: manager.login, password: 'Forum!2026ekb' };

const normalizeLogin = (login) => login.trim().toLowerCase();
const readEmployees = () => JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]');
const publicAccount = ({ login, name, role }) => ({ login, name, role });

async function passwordHash(password, salt) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const digest = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000 },
    key,
    256
  );
  return Array.from(new Uint8Array(digest)).join('.');
}

// Local demo adapter. A backend must verify sessions and enforce the manager role.
export function getSession() {
  if (SERVER_MODE) return null;
  const login = sessionStorage.getItem(SESSION_KEY);
  if (!login) return null;
  if (login === manager.login || login === 'Smirnov.Alexey') return manager;
  const account = readEmployees().find((employee) => employee.login === login);
  return account ? publicAccount(account) : null;
}

export async function signIn(login, password) {
  if (SERVER_MODE) {
    try {
      return await apiRequest('/auth/login', { method: 'POST', body: { login: login.trim(), password } });
    } catch (error) {
      if (error.status === 401) return null;
      throw error;
    }
  }
  const normalized = normalizeLogin(login);
  const isManager = normalized === normalizeLogin(manager.login);
  const account = isManager ? manager : readEmployees().find((employee) => normalizeLogin(employee.login) === normalized);
  const valid = isManager
    ? password === DEMO_LOGIN.password
    : account && await passwordHash(password, account.salt) === account.hash;
  if (!valid) return null;
  sessionStorage.setItem(SESSION_KEY, account.login);
  return publicAccount(account);
}

export async function signOut() {
  if (SERVER_MODE) return apiRequest('/auth/logout', { method: 'POST' });
  sessionStorage.removeItem(SESSION_KEY);
}

function requireManager() {
  if (getSession()?.role !== 'manager') throw new Error('Доступ есть только у руководителя.');
}

export async function listAccounts() {
  if (SERVER_MODE) return apiRequest('/users');
  requireManager();
  return [manager, ...readEmployees().map(publicAccount)];
}

export async function issueAccount({ login, name, password }) {
  if (SERVER_MODE) return apiRequest('/users', { method: 'POST', body: { login, name, password } });
  requireManager();
  const cleanLogin = login.trim();
  const cleanName = name.trim();
  if (!cleanName || !/^[a-z0-9._-]{3,48}$/i.test(cleanLogin)) {
    throw new Error('Укажите имя и логин из 3–48 латинских букв, цифр, точек, дефисов или подчёркиваний.');
  }
  if (password.length < 8 || !password.trim()) throw new Error('Введите пароль длиной от 8 символов.');

  const salt = crypto.randomUUID();
  const hash = await passwordHash(password, salt);
  const account = { login: cleanLogin, name: cleanName, role: 'user', salt, hash };

  await navigator.locks.request(ACCOUNTS_KEY, () => {
    requireManager();
    const accounts = readEmployees();
    if ([manager, ...accounts].some((item) => normalizeLogin(item.login) === normalizeLogin(cleanLogin))) {
      throw new Error('Этот логин уже занят.');
    }
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify([...accounts, account]));
  });
  return publicAccount(account);
}
