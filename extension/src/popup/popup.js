const app = document.getElementById('app');

const state = {
  view: 'loading', // loading | auth | main
  authMode: 'login', // login | register
  tab: 'my', // my | public
  user: null,
  personalQuestions: [],
  publicQuestions: [],
  personalQuestionSets: [],
  publicQuestionSets: [],
  variables: [],
  search: '',
  publicSearch: '',
  activeMySetId: null, // null = "All"
  activePublicSetId: null, // null = "All"
  newSetName: '',
  showVariables: false,
  editingQuestion: null, // { mode: 'create' | 'edit', question? }
  banner: null, // { type: 'error' | 'status', message }
  busy: false,
  loopSummary: null, // { pagesVisited, filled, unanswered, stoppedReason }
};

function send(type, payload) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type, payload }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!response || !response.ok) {
        reject(new Error(response?.error || 'Unknown error'));
        return;
      }
      resolve(response.result);
    });
  });
}

function setBanner(type, message) {
  state.banner = message ? { type, message } : null;
}

async function withBusy(fn) {
  state.busy = true;
  render();
  try {
    await fn();
  } catch (err) {
    setBanner('error', err.message);
  } finally {
    state.busy = false;
    render();
  }
}

async function bootstrap() {
  try {
    const s = await send('GET_STATE');
    state.user = s.user;
    state.personalQuestions = s.personalQuestions;
    state.publicQuestions = s.publicQuestions;
    state.personalQuestionSets = s.personalQuestionSets;
    state.publicQuestionSets = s.publicQuestionSets;
    state.variables = s.variables;
    state.lastSyncedAt = s.lastSyncedAt;
    state.view = s.user ? 'main' : 'auth';
  } catch (err) {
    state.view = 'boot-error';
    state.bootError = err.message;
  }
  render();
}

// ---------- Auth ----------

function renderAuth() {
  const isRegister = state.authMode === 'register';
  return `
    <div class="auth-screen">
      <h1>Fillr</h1>
      <p class="muted">${isRegister ? 'Create your account' : 'Sign in to continue'}</p>
      ${state.banner ? bannerHtml() : ''}
      <form class="auth-form" id="auth-form">
        <label for="auth-email">Email</label>
        <input id="auth-email" type="email" required autofocus />
        <label for="auth-password">Password</label>
        <input id="auth-password" type="password" required minlength="8" />
        <button type="submit" ${state.busy ? 'disabled' : ''}>
          ${state.busy ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}
        </button>
      </form>
      <div class="auth-switch">
        ${
          isRegister
            ? `Already have an account? <a href="#" id="switch-auth">Sign in</a>`
            : `New here? <a href="#" id="switch-auth">Create an account</a>`
        }
      </div>
    </div>
  `;
}

function bindAuthEvents() {
  document.getElementById('switch-auth')?.addEventListener('click', (e) => {
    e.preventDefault();
    state.authMode = state.authMode === 'login' ? 'register' : 'login';
    setBanner(null);
    render();
  });

  document.getElementById('auth-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    const type = state.authMode === 'register' ? 'AUTH_REGISTER' : 'AUTH_LOGIN';

    withBusy(async () => {
      const { user } = await send(type, { email, password });
      state.user = user;
      state.view = 'main';
      setBanner(null);
      await refreshAll();
    });
  });
}

// ---------- Main shell ----------

function bannerHtml() {
  if (!state.banner) return '';
  const cls = state.banner.type === 'error' ? 'error-banner' : 'status-banner';
  return `<div class="${cls}">${escapeHtml(state.banner.message)}</div>`;
}

const STOP_REASON_LABEL = {
  reached_submit: 'Stopped before a Submit/Finish button — review your answers, then submit it yourself.',
  no_next_button: "Stopped — couldn't find a Next/Continue button on this page.",
  stuck: "Stopped — clicking Next didn't seem to move to a new question.",
  max_iterations: 'Stopped after 50 questions (safety limit).',
};

function renderLoopSummary() {
  if (!state.loopSummary) return '';
  const { pagesVisited, filled, unanswered, stoppedReason } = state.loopSummary;
  return `
    <div class="form-block">
      <div class="section-title">Auto-run summary</div>
      <div>Visited ${pagesVisited} question${pagesVisited === 1 ? '' : 's'}, filled ${filled}.</div>
      <div class="muted" style="margin-top:4px;">${escapeHtml(STOP_REASON_LABEL[stoppedReason] || stoppedReason)}</div>
      ${
        unanswered.length > 0
          ? `
        <div class="section-title" style="margin-top:10px;">Not answered (no saved match)</div>
        ${unanswered.map((q) => `<div class="qa-card" style="padding:6px 10px;">${escapeHtml(q)}</div>`).join('')}
      `
          : ''
      }
    </div>
  `;
}

function renderMain() {
  return `
    <div class="header">
      <div class="brand"><span class="dot"></span> Fillr</div>
      <div class="header-actions">
        <span class="muted" style="align-self:center;">${escapeHtml(state.user?.email || '')}</span>
        <button class="icon-btn" id="logout-btn">Log out</button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab ${state.tab === 'my' ? 'active' : ''}" data-tab="my">My Questions</button>
      <button class="tab ${state.tab === 'public' ? 'active' : ''}" data-tab="public">Public Questions</button>
    </div>

    <div class="actions-row">
      <button id="run-autofill-btn" ${state.busy ? 'disabled' : ''}>▶ Run Autofill</button>
      <button class="secondary" id="sync-btn" ${state.busy ? 'disabled' : ''}>⟳ Sync</button>
    </div>
    <div class="actions-row" style="padding-top:0;">
      <button class="secondary" id="run-autofill-loop-btn" ${state.busy ? 'disabled' : ''}>
        ⏩ Auto-Run Quiz (fill → Next → repeat)
      </button>
    </div>

    <div class="panel" id="panel">
      ${bannerHtml()}
      ${renderLoopSummary()}
      ${state.tab === 'my' ? renderMyQuestionsTab() : renderPublicQuestionsTab()}
    </div>

    <div class="footer-hint">
      ${state.lastSyncedAt ? `Last synced ${new Date(state.lastSyncedAt).toLocaleTimeString()}` : 'Not synced yet'}
    </div>
  `;
}

// ---------- Sets (shared rendering for both tabs) ----------

function renderSetChips(sets, activeSetId, { chipAttr, deletable }) {
  const allChip = `<span class="variable-chip set-chip ${activeSetId === null ? 'active' : ''}" data-${chipAttr}="">All</span>`;
  const chips = sets
    .map((s) => {
      const isActive = activeSetId === s.id;
      return `
        <span class="variable-chip set-chip ${isActive ? 'active' : ''}" data-${chipAttr}="${s.id}">
          ${escapeHtml(s.name)} (${s.questionCount ?? 0})
          ${deletable ? `<button data-delete-set="${s.id}" title="Delete set">✕</button>` : ''}
        </span>`;
    })
    .join('');
  return `<div class="variables-list">${allChip}${chips}</div>`;
}

// ---------- My Questions tab ----------

function renderVariablesSection() {
  const chips = state.variables
    .map(
      (v) => `
      <span class="variable-chip">
        {{${escapeHtml(v.name)}}} = ${escapeHtml(v.value)}
        <button data-delete-variable="${v.id}" title="Delete">✕</button>
      </span>`
    )
    .join('');

  return `
    <div class="form-block">
      <div class="section-title" id="toggle-variables" style="cursor:pointer;">
        ${state.showVariables ? '▾' : '▸'} My Variables (used in fill-in-the-blank answers)
      </div>
      ${
        state.showVariables
          ? `
        <div class="variables-list">${chips || '<span class="muted">No variables yet.</span>'}</div>
        <form id="variable-form" style="display:flex; gap:6px;">
          <input id="variable-name" placeholder="name" style="margin-bottom:0;" required />
          <input id="variable-value" placeholder="value" style="margin-bottom:0;" required />
          <button type="submit" style="flex:0 0 auto;">Add</button>
        </form>
      `
          : ''
      }
    </div>
  `;
}

function renderQuestionForm() {
  if (!state.editingQuestion) return '';
  const { mode, question } = state.editingQuestion;
  const currentSetId = question?.setId ?? state.activeMySetId ?? '';
  return `
    <div class="form-block">
      <div class="section-title">${mode === 'edit' ? 'Edit question' : 'Add question'}</div>
      <form id="question-form">
        <label for="qf-set">Set</label>
        <select id="qf-set">
          <option value="">No set</option>
          ${state.personalQuestionSets
            .map((s) => `<option value="${s.id}" ${String(currentSetId) === String(s.id) ? 'selected' : ''}>${escapeHtml(s.name)}</option>`)
            .join('')}
        </select>
        <label for="qf-question">Question</label>
        <input id="qf-question" value="${escapeHtml(question?.question || '')}" required />
        <label for="qf-answer-type">Answer type</label>
        <select id="qf-answer-type">
          <option value="text" ${question?.answerType !== 'fill_blank' ? 'selected' : ''}>Plain text</option>
          <option value="fill_blank" ${question?.answerType === 'fill_blank' ? 'selected' : ''}>Fill-in-the-blank ({{variable}})</option>
        </select>
        <label for="qf-answer">Answer</label>
        <textarea id="qf-answer" rows="3" required>${escapeHtml(question?.answer || '')}</textarea>
        <div class="form-actions">
          <button type="button" class="secondary" id="cancel-question-form">Cancel</button>
          <button type="submit">Save</button>
        </div>
      </form>
    </div>
  `;
}

function renderMyQuestionsTab() {
  const bySet = state.personalQuestions.filter((q) =>
    state.activeMySetId === null ? true : q.setId === state.activeMySetId
  );
  const filtered = bySet.filter((q) => q.question.toLowerCase().includes(state.search.toLowerCase()));

  const cards = filtered
    .map(
      (q) => `
      <div class="qa-card">
        <div class="qa-question">${escapeHtml(q.question)}${
          q.answerType === 'fill_blank' ? '<span class="badge fill_blank">Fill-in-blank</span>' : ''
        }</div>
        <div class="qa-answer">${escapeHtml(q.answer)}</div>
        <div class="qa-actions">
          <button class="link" data-edit-question="${q.id}">Edit</button>
          <button class="link danger" data-delete-question="${q.id}">Delete</button>
        </div>
      </div>`
    )
    .join('');

  return `
    <div class="form-block">
      <div class="section-title">Sets</div>
      ${renderSetChips(state.personalQuestionSets, state.activeMySetId, { chipAttr: 'my-set', deletable: true })}
      <form id="new-my-set-form" style="display:flex; gap:6px; margin-top:8px;">
        <input id="new-my-set-name" placeholder="New set name…" style="margin-bottom:0;" value="${escapeHtml(state.newSetName)}" />
        <button type="submit" style="flex:0 0 auto;">Add set</button>
      </form>
    </div>

    ${renderVariablesSection()}
    ${renderQuestionForm()}
    ${
      !state.editingQuestion
        ? `<button id="add-question-btn" style="width:100%; margin-bottom:12px;">+ Add question</button>`
        : ''
    }
    <input class="search-input" id="my-search" placeholder="Search my questions…" value="${escapeHtml(state.search)}" />
    ${cards || `<div class="empty-state">No saved questions${state.activeMySetId ? ' in this set' : ''} yet. Add one above, or copy from Public Questions.</div>`}
  `;
}

// ---------- Public Questions tab ----------

function renderPublicQuestionsTab() {
  const bySet = state.publicQuestions.filter((q) =>
    state.activePublicSetId === null ? true : q.setId === state.activePublicSetId
  );
  const filtered = bySet.filter((q) => q.question.toLowerCase().includes(state.publicSearch.toLowerCase()));

  const activeSet = state.publicQuestionSets.find((s) => s.id === state.activePublicSetId);

  const cards = filtered
    .map(
      (q) => `
      <div class="qa-card">
        <div class="qa-question">${escapeHtml(q.question)}${
          q.answerType === 'fill_blank' ? '<span class="badge fill_blank">Fill-in-blank</span>' : ''
        }</div>
        <div class="qa-answer">${escapeHtml(q.answer)}</div>
        <div class="qa-actions">
          <button class="link" data-copy-question="${q.id}">Copy to My Questions</button>
        </div>
      </div>`
    )
    .join('');

  return `
    <div class="form-block">
      <div class="section-title">Sets</div>
      ${renderSetChips(state.publicQuestionSets, state.activePublicSetId, { chipAttr: 'public-set', deletable: false })}
      ${
        activeSet
          ? `<button id="copy-set-btn" style="width:100%; margin-top:8px;">⧉ Copy entire "${escapeHtml(
              activeSet.name
            )}" set to My Questions</button>`
          : ''
      }
    </div>

    <input class="search-input" id="public-search" placeholder="Search public questions…" value="${escapeHtml(
      state.publicSearch
    )}" />
    ${cards || `<div class="empty-state">No public questions${state.activePublicSetId ? ' in this set' : ''} available. Try Sync, or check back later.</div>`}
  `;
}

// ---------- Event binding ----------

function bindMainEvents() {
  document.getElementById('logout-btn')?.addEventListener('click', () => {
    withBusy(async () => {
      await send('AUTH_LOGOUT');
      Object.assign(state, {
        view: 'auth',
        user: null,
        personalQuestions: [],
        publicQuestions: [],
        personalQuestionSets: [],
        publicQuestionSets: [],
        variables: [],
        activeMySetId: null,
        activePublicSetId: null,
        loopSummary: null,
      });
    });
  });

  document.querySelectorAll('.tab').forEach((el) =>
    el.addEventListener('click', () => {
      state.tab = el.dataset.tab;
      setBanner(null);
      state.editingQuestion = null;
      render();
    })
  );

  document.getElementById('run-autofill-btn')?.addEventListener('click', () => {
    state.loopSummary = null;
    withBusy(async () => {
      const result = await send('RUN_AUTOFILL');
      if (!result?.ok) throw new Error(result?.error || 'Autofill failed');
      setBanner('status', result.result.message);
    });
  });

  document.getElementById('run-autofill-loop-btn')?.addEventListener('click', () => {
    setBanner(null);
    withBusy(async () => {
      const result = await send('RUN_AUTOFILL_LOOP');
      if (!result?.ok) throw new Error(result?.error || 'Auto-run failed');
      state.loopSummary = result.result;
    });
  });

  document.getElementById('sync-btn')?.addEventListener('click', () => {
    withBusy(refreshAll);
  });

  bindMyQuestionsEvents();
  bindPublicQuestionsEvents();
}

function bindMyQuestionsEvents() {
  document.querySelectorAll('[data-my-set]').forEach((chip) =>
    chip.addEventListener('click', (e) => {
      if (e.target.closest('[data-delete-set]')) return;
      const raw = chip.dataset.mySet;
      state.activeMySetId = raw === '' ? null : Number(raw);
      render();
    })
  );

  document.querySelectorAll('[data-delete-set]').forEach((btn) =>
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = Number(btn.dataset.deleteSet);
      if (!confirm('Delete this set and every question inside it?')) return;
      withBusy(async () => {
        const { sets, questions } = await send('DELETE_QUESTION_SET', { id });
        state.personalQuestionSets = sets;
        state.personalQuestions = questions;
        if (state.activeMySetId === id) state.activeMySetId = null;
      });
    })
  );

  document.getElementById('new-my-set-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('new-my-set-name').value.trim();
    if (!name) return;
    withBusy(async () => {
      state.personalQuestionSets = await send('CREATE_QUESTION_SET', { name });
      state.newSetName = '';
    });
  });

  document.getElementById('toggle-variables')?.addEventListener('click', () => {
    state.showVariables = !state.showVariables;
    render();
  });

  document.getElementById('variable-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('variable-name').value.trim();
    const value = document.getElementById('variable-value').value.trim();
    withBusy(async () => {
      state.variables = await send('CREATE_VARIABLE', { name, value });
    });
  });

  document.querySelectorAll('[data-delete-variable]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.deleteVariable);
      withBusy(async () => {
        state.variables = await send('DELETE_VARIABLE', { id });
      });
    })
  );

  document.getElementById('add-question-btn')?.addEventListener('click', () => {
    state.editingQuestion = { mode: 'create' };
    render();
  });

  document.getElementById('cancel-question-form')?.addEventListener('click', () => {
    state.editingQuestion = null;
    render();
  });

  document.getElementById('question-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const question = document.getElementById('qf-question').value.trim();
    const answerType = document.getElementById('qf-answer-type').value;
    const answer = document.getElementById('qf-answer').value.trim();
    const setIdRaw = document.getElementById('qf-set').value;
    const setId = setIdRaw === '' ? null : Number(setIdRaw);

    withBusy(async () => {
      if (state.editingQuestion.mode === 'edit') {
        const id = state.editingQuestion.question.id;
        state.personalQuestions = await send('UPDATE_QUESTION', {
          id,
          patch: { question, answerType, answer, setId },
        });
      } else {
        state.personalQuestions = await send('CREATE_QUESTION', { question, answerType, answer, setId });
      }
      state.editingQuestion = null;
    });
  });

  document.querySelectorAll('[data-edit-question]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.editQuestion);
      const question = state.personalQuestions.find((q) => q.id === id);
      state.editingQuestion = { mode: 'edit', question };
      render();
    })
  );

  document.querySelectorAll('[data-delete-question]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.deleteQuestion);
      if (!confirm('Delete this question?')) return;
      withBusy(async () => {
        state.personalQuestions = await send('DELETE_QUESTION', { id });
      });
    })
  );

  document.getElementById('my-search')?.addEventListener('input', (e) => {
    state.search = e.target.value;
    render();
  });
}

function bindPublicQuestionsEvents() {
  document.querySelectorAll('[data-public-set]').forEach((chip) =>
    chip.addEventListener('click', () => {
      const raw = chip.dataset.publicSet;
      state.activePublicSetId = raw === '' ? null : Number(raw);
      render();
    })
  );

  document.getElementById('copy-set-btn')?.addEventListener('click', () => {
    const setId = state.activePublicSetId;
    withBusy(async () => {
      const { questions, sets } = await send('COPY_PUBLIC_QUESTION_SET', { id: setId });
      state.personalQuestions = questions;
      state.personalQuestionSets = sets;
      setBanner('status', 'Copied the whole set to My Questions.');
      state.tab = 'my';
      state.activeMySetId = setId;
    });
  });

  document.getElementById('public-search')?.addEventListener('input', (e) => {
    state.publicSearch = e.target.value;
    render();
  });

  document.querySelectorAll('[data-copy-question]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.copyQuestion);
      withBusy(async () => {
        const { questions, sets } = await send('COPY_PUBLIC_QUESTION', { id });
        state.personalQuestions = questions;
        state.personalQuestionSets = sets;
        setBanner('status', 'Copied to My Questions.');
        state.tab = 'my';
      });
    })
  );
}

async function refreshAll() {
  const result = await send('SYNC');
  state.personalQuestions = result.personalQuestions;
  state.publicQuestions = result.publicQuestions;
  state.personalQuestionSets = result.personalQuestionSets || [];
  state.publicQuestionSets = result.publicQuestionSets || [];
  state.variables = result.variables;
  state.lastSyncedAt = result.syncedAt;
  setBanner('status', 'Synced successfully.');
}

// ---------- Utilities ----------

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

function render() {
  if (state.view === 'loading') {
    app.innerHTML = `<p class="muted" style="padding:20px;">Loading…</p>`;
    return;
  }
  if (state.view === 'boot-error') {
    app.innerHTML = `<div style="padding:16px;">
      <div class="error-banner">Couldn't start: ${escapeHtml(state.bootError)}</div>
      <p class="muted">Check the background service worker's console (chrome://extensions → Fillr → "service worker") for more detail.</p>
    </div>`;
    return;
  }
  if (state.view === 'auth') {
    app.innerHTML = renderAuth();
    bindAuthEvents();
    return;
  }
  app.innerHTML = renderMain();
  bindMainEvents();
}

bootstrap();
