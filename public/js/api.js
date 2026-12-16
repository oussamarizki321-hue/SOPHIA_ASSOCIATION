import { translateError } from './i18n.js';

export async function api(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData ? {} : { 'Content-Type': 'application/json' };

  let res;
  try {
    res = await fetch(path, {
      credentials: 'include',
      ...options,
      headers: {
        ...headers,
        ...(options.headers || {}),
      },
      body: isFormData
        ? options.body
        : options.body && typeof options.body !== 'string'
          ? JSON.stringify(options.body)
          : options.body,
    });
  } catch (err) {
    if (err instanceof TypeError) err.message = translateError(err.message);
    throw err;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(translateError(data.error || `Request failed (${res.status})`));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function subscribeToEvents(onUpdate) {
  const es = new EventSource('/api/events');
  es.addEventListener('content-updated', (e) => {
    try {
      const payload = JSON.parse(e.data || '{}');
      onUpdate(payload);
    } catch {
      onUpdate({});
    }
  });
  return es;
}
