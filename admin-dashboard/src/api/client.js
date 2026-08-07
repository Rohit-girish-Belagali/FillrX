const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';
const TOKEN_KEY = 'fillr_admin_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null;

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const message = data.error || `Request failed with status ${res.status}`;
    const error = new Error(message);
    error.status = res.status;
    error.details = data.details;
    throw error;
  }

  return data;
}

export const api = {
  login: (email, password) =>
    request('/api/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  me: () => request('/api/auth/me'),
  listPublicQuestions: (search, setId) => {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (setId) params.set('setId', setId);
    const qs = params.toString();
    return request(`/api/public-questions${qs ? `?${qs}` : ''}`);
  },
  createPublicQuestion: (payload) =>
    request('/api/public-questions', { method: 'POST', body: payload }),
  updatePublicQuestion: (id, payload) =>
    request(`/api/public-questions/${id}`, { method: 'PUT', body: payload }),
  deletePublicQuestion: (id) => request(`/api/public-questions/${id}`, { method: 'DELETE' }),

  listPublicQuestionSets: () => request('/api/public-question-sets'),
  createPublicQuestionSet: (name) =>
    request('/api/public-question-sets', { method: 'POST', body: { name } }),
  renamePublicQuestionSet: (id, name) =>
    request(`/api/public-question-sets/${id}`, { method: 'PUT', body: { name } }),
  deletePublicQuestionSet: (id) =>
    request(`/api/public-question-sets/${id}`, { method: 'DELETE' }),
};
