export function getAuthHeaders() {
  const token = localStorage.getItem('srs_token') || '';
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['x-auth-token'] = token;
  return headers;
}

export async function apiRequest(path, options = {}) {
  const headers = {
    ...getAuthHeaders(),
    ...(options.headers || {})
  };
  const method = (options.method || 'GET').toUpperCase();
  const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    headers,
    ...(options.body !== undefined ? { body: options.body } : {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `API request failed (${response.status}).`);
  }
  return data;
}

export const api = {
  get: (path) => apiRequest(path, { method: 'GET' }),
  post: (path, body) => apiRequest(path, { method: 'POST', body: JSON.stringify(body) }),
  put: (path, body) => apiRequest(path, { method: 'PUT', body: JSON.stringify(body) }),
  del: (path) => apiRequest(path, { method: 'DELETE' })
};
