export async function api(path, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData ? {} : { 'Content-Type': 'application/json' };

  const res = await fetch(path, {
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

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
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
