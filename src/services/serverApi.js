export const SERVER_MODE = import.meta.env?.VITE_FORUM_SERVER === '1';

export async function apiRequest(path, { method = 'GET', body, signal } = {}) {
  const form = body instanceof FormData;
  const response = await fetch('/api' + path, {
    method, signal, credentials: 'same-origin',
    headers: body != null && !form ? { 'Content-Type': 'application/json' } : undefined,
    body: body == null || form ? body : JSON.stringify(body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    const message = typeof result.detail === 'string' ? result.detail : `Сервер вернул ошибку ${response.status}.`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

export async function loadServerSession() {
  try {
    return await apiRequest('/auth/me');
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

const uploadIds = new WeakMap();

export async function uploadMeetingRecording(meetingId, file) {
  if (!file) throw new Error('Сначала выберите запись.');
  const body = new FormData();
  body.set('file', file);
  if (!uploadIds.has(file)) uploadIds.set(file, crypto.randomUUID());
  body.set('request_id', uploadIds.get(file));
  return apiRequest(`/meetings/${encodeURIComponent(meetingId)}/recordings`, { method: 'POST', body });
}
