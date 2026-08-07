// Classic script, depends on globals from constants.js. Loaded into both the
// background service worker (via importScripts) and the popup (via <script>).

async function fillrGetSettings() {
  const data = await chrome.storage.local.get([
    FILLR_STORAGE_KEYS.apiBaseUrl,
    FILLR_STORAGE_KEYS.token,
  ]);
  return {
    apiBaseUrl: data[FILLR_STORAGE_KEYS.apiBaseUrl] || FILLR_DEFAULT_API_BASE_URL,
    token: data[FILLR_STORAGE_KEYS.token] || null,
  };
}

async function fillrApiRequest(path, { method = 'GET', body, auth = true } = {}) {
  const { apiBaseUrl, token } = await fillrGetSettings();
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    if (!token) {
      const err = new Error('Not signed in');
      err.code = 'NOT_AUTHENTICATED';
      throw err;
    }
    headers.Authorization = `Bearer ${token}`;
  }

  let res;
  try {
    res = await fetch(`${apiBaseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new Error(`Could not reach the Fillr server at ${apiBaseUrl}. ${err.message}`);
  }

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

const fillrApi = {
  login: (email, password) =>
    fillrApiRequest('/api/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  register: (email, password) =>
    fillrApiRequest('/api/auth/register', {
      method: 'POST',
      body: { email, password },
      auth: false,
    }),
  me: () => fillrApiRequest('/api/auth/me'),

  listQuestions: (search) =>
    fillrApiRequest(`/api/questions${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  createQuestion: (payload) => fillrApiRequest('/api/questions', { method: 'POST', body: payload }),
  updateQuestion: (id, payload) =>
    fillrApiRequest(`/api/questions/${id}`, { method: 'PUT', body: payload }),
  deleteQuestion: (id) => fillrApiRequest(`/api/questions/${id}`, { method: 'DELETE' }),

  listPublicQuestions: (search) =>
    fillrApiRequest(
      `/api/public-questions${search ? `?search=${encodeURIComponent(search)}` : ''}`
    ),
  copyPublicQuestion: (id) =>
    fillrApiRequest(`/api/public-questions/${id}/copy`, { method: 'POST' }),

  listQuestionSets: () => fillrApiRequest('/api/question-sets'),
  createQuestionSet: (name) =>
    fillrApiRequest('/api/question-sets', { method: 'POST', body: { name } }),
  deleteQuestionSet: (id) => fillrApiRequest(`/api/question-sets/${id}`, { method: 'DELETE' }),

  listPublicQuestionSets: () => fillrApiRequest('/api/public-question-sets'),
  copyPublicQuestionSet: (id) =>
    fillrApiRequest(`/api/public-question-sets/${id}/copy`, { method: 'POST' }),

  listVariables: () => fillrApiRequest('/api/variables'),
  createVariable: (payload) => fillrApiRequest('/api/variables', { method: 'POST', body: payload }),
  updateVariable: (id, payload) =>
    fillrApiRequest(`/api/variables/${id}`, { method: 'PUT', body: payload }),
  deleteVariable: (id) => fillrApiRequest(`/api/variables/${id}`, { method: 'DELETE' }),

  sync: () => fillrApiRequest('/api/sync'),
};
