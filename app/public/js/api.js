export async function apiRequest(url, options = {}) {
  const config = {
    credentials: 'same-origin',
    ...options
  };

  if (config.body && !(config.body instanceof FormData) && typeof config.body === 'object') {
    config.headers = {
      'Content-Type': 'application/json',
      ...(config.headers || {})
    };
    config.body = JSON.stringify(config.body);
  }

  const res = await fetch(url, config);
  if (res.status === 401) {
    window.location.href = '/login.html';
    throw new Error('Sesión expirada.');
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    throw new Error((data && data.error) || `Error HTTP ${res.status}`);
  }
  return data;
}
