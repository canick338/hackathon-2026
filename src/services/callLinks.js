const storageKey = (meetingId) => `forum-erp.call-link.${meetingId}`;

export function normalizeCallLink(value) {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function getCallLink(meetingId) {
  return normalizeCallLink(localStorage.getItem(storageKey(meetingId)) || '') || '';
}

export function saveCallLink(meetingId, value) {
  if (!value.trim()) {
    localStorage.removeItem(storageKey(meetingId));
    return '';
  }
  const link = normalizeCallLink(value);
  if (!link) throw new Error('Введите ссылку на созвон, которая начинается с https://.');
  localStorage.setItem(storageKey(meetingId), link);
  return link;
}
