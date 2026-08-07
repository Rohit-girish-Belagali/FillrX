importScripts('../shared/constants.js', '../shared/api.js');

// Central message router. The popup sends { type, payload } messages here so
// that API calls and chrome.storage access happen from one place; the
// content script is only messaged for the "run autofill" action.

async function handleMessage(message) {
  switch (message.type) {
    case 'AUTH_LOGIN': {
      const { email, password } = message.payload;
      const { token, user } = await fillrApi.login(email, password);
      await chrome.storage.local.set({
        [FILLR_STORAGE_KEYS.token]: token,
        [FILLR_STORAGE_KEYS.user]: user,
      });
      return { token, user };
    }

    case 'AUTH_REGISTER': {
      const { email, password } = message.payload;
      const { token, user } = await fillrApi.register(email, password);
      await chrome.storage.local.set({
        [FILLR_STORAGE_KEYS.token]: token,
        [FILLR_STORAGE_KEYS.user]: user,
      });
      return { token, user };
    }

    case 'AUTH_LOGOUT': {
      await chrome.storage.local.remove([
        FILLR_STORAGE_KEYS.token,
        FILLR_STORAGE_KEYS.user,
        FILLR_STORAGE_KEYS.personalQuestions,
        FILLR_STORAGE_KEYS.publicQuestions,
        FILLR_STORAGE_KEYS.personalQuestionSets,
        FILLR_STORAGE_KEYS.publicQuestionSets,
        FILLR_STORAGE_KEYS.variables,
      ]);
      return { ok: true };
    }

    case 'SET_API_BASE_URL': {
      await chrome.storage.local.set({ [FILLR_STORAGE_KEYS.apiBaseUrl]: message.payload.url });
      return { ok: true };
    }

    case 'GET_STATE': {
      const data = await chrome.storage.local.get(null);
      return {
        apiBaseUrl: data[FILLR_STORAGE_KEYS.apiBaseUrl] || FILLR_DEFAULT_API_BASE_URL,
        token: data[FILLR_STORAGE_KEYS.token] || null,
        user: data[FILLR_STORAGE_KEYS.user] || null,
        personalQuestions: data[FILLR_STORAGE_KEYS.personalQuestions] || [],
        publicQuestions: data[FILLR_STORAGE_KEYS.publicQuestions] || [],
        personalQuestionSets: data[FILLR_STORAGE_KEYS.personalQuestionSets] || [],
        publicQuestionSets: data[FILLR_STORAGE_KEYS.publicQuestionSets] || [],
        variables: data[FILLR_STORAGE_KEYS.variables] || [],
        lastSyncedAt: data[FILLR_STORAGE_KEYS.lastSyncedAt] || null,
      };
    }

    case 'SYNC': {
      const result = await fillrApi.sync();
      await chrome.storage.local.set({
        [FILLR_STORAGE_KEYS.personalQuestions]: result.personalQuestions,
        [FILLR_STORAGE_KEYS.publicQuestions]: result.publicQuestions,
        [FILLR_STORAGE_KEYS.personalQuestionSets]: result.personalQuestionSets || [],
        [FILLR_STORAGE_KEYS.publicQuestionSets]: result.publicQuestionSets || [],
        [FILLR_STORAGE_KEYS.variables]: result.variables,
        [FILLR_STORAGE_KEYS.lastSyncedAt]: result.syncedAt,
      });
      return result;
    }

    case 'CREATE_QUESTION': {
      const { question } = await fillrApi.createQuestion(message.payload);
      return refreshPersonalQuestions(question);
    }

    case 'UPDATE_QUESTION': {
      const { id, patch } = message.payload;
      const { question } = await fillrApi.updateQuestion(id, patch);
      return refreshPersonalQuestions(question, id);
    }

    case 'DELETE_QUESTION': {
      await fillrApi.deleteQuestion(message.payload.id);
      return refreshPersonalQuestions(null, message.payload.id, true);
    }

    case 'LIST_PUBLIC_QUESTIONS': {
      const { questions } = await fillrApi.listPublicQuestions(message.payload?.search);
      await chrome.storage.local.set({ [FILLR_STORAGE_KEYS.publicQuestions]: questions });
      return questions;
    }

    case 'COPY_PUBLIC_QUESTION': {
      const { question } = await fillrApi.copyPublicQuestion(message.payload.id);
      const questions = await refreshPersonalQuestions(question);
      // A single-question copy can auto-create a matching personal set on
      // the backend (mirroring the source's set name), so refetch sets too.
      const sets = await refetchPersonalQuestionSets();
      return { questions, sets };
    }

    case 'LIST_QUESTION_SETS': {
      const sets = await refetchPersonalQuestionSets();
      return sets;
    }

    case 'CREATE_QUESTION_SET': {
      await fillrApi.createQuestionSet(message.payload.name);
      return refetchPersonalQuestionSets();
    }

    case 'DELETE_QUESTION_SET': {
      await fillrApi.deleteQuestionSet(message.payload.id);
      const sets = await refetchPersonalQuestionSets();
      // Deleting a set cascades to delete its questions on the backend —
      // refetch questions too so the popup doesn't show orphaned entries.
      const { questions } = await fillrApi.listQuestions();
      await chrome.storage.local.set({ [FILLR_STORAGE_KEYS.personalQuestions]: questions });
      return { sets, questions };
    }

    case 'LIST_PUBLIC_QUESTION_SETS': {
      const { sets } = await fillrApi.listPublicQuestionSets();
      await chrome.storage.local.set({ [FILLR_STORAGE_KEYS.publicQuestionSets]: sets });
      return sets;
    }

    case 'COPY_PUBLIC_QUESTION_SET': {
      const { questions: copied } = await fillrApi.copyPublicQuestionSet(message.payload.id);
      const { [FILLR_STORAGE_KEYS.personalQuestions]: existing = [] } = await chrome.storage.local.get(
        FILLR_STORAGE_KEYS.personalQuestions
      );
      const byId = new Map(existing.map((q) => [q.id, q]));
      copied.forEach((q) => byId.set(q.id, q));
      const questions = Array.from(byId.values());
      await chrome.storage.local.set({ [FILLR_STORAGE_KEYS.personalQuestions]: questions });
      const sets = await refetchPersonalQuestionSets();
      return { questions, sets };
    }

    case 'CREATE_VARIABLE': {
      const { variable } = await fillrApi.createVariable(message.payload);
      return refreshVariables(variable);
    }

    case 'UPDATE_VARIABLE': {
      const { id, patch } = message.payload;
      const { variable } = await fillrApi.updateVariable(id, patch);
      return refreshVariables(variable, id);
    }

    case 'DELETE_VARIABLE': {
      await fillrApi.deleteVariable(message.payload.id);
      return refreshVariables(null, message.payload.id, true);
    }

    case 'RUN_AUTOFILL': {
      const tab = await getActiveTab();
      return sendToContentScript(tab.id, { type: 'FILLR_RUN_AUTOFILL' });
    }

    case 'RUN_AUTOFILL_LOOP': {
      const tab = await getActiveTab();
      // Runs entirely inside the content script's message handler, which
      // clicks through Next/Continue itself — this just waits for the final
      // summary once it stops (submit reached, stuck, or no Next button).
      return sendToContentScript(tab.id, { type: 'FILLR_RUN_AUTOFILL_LOOP' });
    }

    default:
      throw new Error(`Unknown message type: ${message.type}`);
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('No active tab found');
  if (!tab.url || /^(chrome|chrome-extension|edge|about|devtools):/.test(tab.url)) {
    throw new Error("Fillr can't run on this kind of browser page — open it on the actual form/quiz page.");
  }
  return tab;
}

// Content scripts only auto-inject when a page loads — a tab that was
// already open before the extension was installed/reloaded won't have it,
// and chrome.tabs.sendMessage fails with "Receiving end does not exist" in
// that case. Inject it on demand and retry once instead of surfacing that
// confusing error to the user.
async function sendToContentScript(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    if (!/Receiving end does not exist/.test(err.message || '')) throw err;
    await chrome.scripting.executeScript({ target: { tabId }, files: ['src/content/content.js'] });
    return chrome.tabs.sendMessage(tabId, message);
  }
}

async function refreshPersonalQuestions(upserted, removeId, remove = false) {
  const { [FILLR_STORAGE_KEYS.personalQuestions]: existing = [] } = await chrome.storage.local.get(
    FILLR_STORAGE_KEYS.personalQuestions
  );
  let next = existing;
  if (remove) {
    next = existing.filter((q) => q.id !== removeId);
  } else if (upserted) {
    const idx = existing.findIndex((q) => q.id === upserted.id);
    next = idx === -1 ? [upserted, ...existing] : existing.map((q) => (q.id === upserted.id ? upserted : q));
  }
  await chrome.storage.local.set({ [FILLR_STORAGE_KEYS.personalQuestions]: next });
  return next;
}

async function refetchPersonalQuestionSets() {
  const { sets } = await fillrApi.listQuestionSets();
  await chrome.storage.local.set({ [FILLR_STORAGE_KEYS.personalQuestionSets]: sets });
  return sets;
}

async function refreshVariables(upserted, removeId, remove = false) {
  const { [FILLR_STORAGE_KEYS.variables]: existing = [] } = await chrome.storage.local.get(
    FILLR_STORAGE_KEYS.variables
  );
  let next = existing;
  if (remove) {
    next = existing.filter((v) => v.id !== removeId);
  } else if (upserted) {
    const idx = existing.findIndex((v) => v.id === upserted.id);
    next = idx === -1 ? [upserted, ...existing] : existing.map((v) => (v.id === upserted.id ? upserted : v));
  }
  await chrome.storage.local.set({ [FILLR_STORAGE_KEYS.variables]: next });
  return next;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message)
    .then((result) => sendResponse({ ok: true, result }))
    .catch((err) => sendResponse({ ok: false, error: err.message }));
  return true; // keep the message channel open for the async response
});
