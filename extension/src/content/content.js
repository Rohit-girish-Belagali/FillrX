// Content script: detects form fields on the page, matches them against the
// user's saved questions, and fills them in. Runs only when asked to via the
// FILLR_RUN_AUTOFILL message (sent from the popup's "Run Autofill" button).

(function fillrContentScript() {
  if (window.__fillrContentScriptLoaded) return;
  window.__fillrContentScriptLoaded = true;

  function normalize(text) {
    return (text || '')
      .toLowerCase()
      // Strip a leading option marker ("A.", "B)", "(C)", "3.") so option
      // text compares cleanly against a stored answer that has no marker.
      // Punctuation is mandatory so ordinary words ("A cat is...") survive.
      .replace(/^\s*\(?[a-z0-9]{1,2}(?:\)|[.):-])\s+/i, ' ')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tokenSet(text) {
    return new Set(normalize(text).split(' ').filter(Boolean));
  }

  // Jaccard similarity over word tokens — cheap and effective for short
  // label/question strings ("Email Address" vs "Your email address").
  function similarity(a, b) {
    const setA = tokenSet(a);
    const setB = tokenSet(b);
    if (setA.size === 0 || setB.size === 0) return 0;
    let intersection = 0;
    for (const token of setA) {
      if (setB.has(token)) intersection += 1;
    }
    const union = setA.size + setB.size - intersection;
    return intersection / union;
  }

  const HEADING_SELECTOR =
    'legend, h1, h2, h3, h4, h5, h6, [role="heading"], label, strong, b, p, dt, .question, [class*="question"]';

  // Walk up through ancestors of `startElement`, and at each level look for a
  // preceding sibling that reads like a question/heading rather than an
  // option or unrelated chrome. `excludeNormalized` filters out text that's
  // actually one of the group's own option labels (so climbing doesn't
  // accidentally return an option as if it were the question).
  function findNearbyHeadingText(startElement, excludeNormalized) {
    let node = startElement.closest('label') || startElement;
    for (let depth = 0; depth < 6 && node && node !== document.body; depth += 1) {
      let sibling = node.previousElementSibling;
      while (sibling) {
        const text = sibling.matches?.(HEADING_SELECTOR)
          ? sibling.textContent
          : sibling.textContent?.length < 300
            ? sibling.textContent
            : '';
        const normalized = normalize(text);
        if (normalized && !excludeNormalized.has(normalized)) return text;
        sibling = sibling.previousElementSibling;
      }
      node = node.parentElement;
    }
    return '';
  }

  // `preferNearbyHeading` should only be set for a standalone answer field
  // (text input/textarea/select) — NOT when extracting an option's own label
  // inside a radio/checkbox group, where it would wrongly return the group's
  // question text instead of this option's text.
  function getFieldLabelText(field, { preferNearbyHeading = false } = {}) {
    const parts = [];

    if (field.id) {
      const labelFor = document.querySelector(`label[for="${CSS.escape(field.id)}"]`);
      if (labelFor) parts.push(labelFor.textContent);
    }

    const closestLabel = field.closest('label');
    if (closestLabel) parts.push(closestLabel.textContent);

    if (field.getAttribute('aria-label')) parts.push(field.getAttribute('aria-label'));

    const describedBy = field.getAttribute('aria-describedby');
    if (describedBy) {
      describedBy.split(' ').forEach((id) => {
        const el = document.getElementById(id);
        if (el) parts.push(el.textContent);
      });
    }

    // A <textarea>/<input>'s placeholder is usually generic UI chrome
    // ("Write your answer here...", "Type here") rather than the actual
    // question — for a standalone answer field, the real question is almost
    // always the visible heading/paragraph rendered just above it, so prefer
    // that over the placeholder when nothing more specific matched yet.
    if (parts.length === 0 && preferNearbyHeading) {
      const nearby = findNearbyHeadingText(field, new Set());
      if (nearby) parts.push(nearby);
    }

    if (parts.length === 0 && field.placeholder) parts.push(field.placeholder);
    if (parts.length === 0 && field.name) parts.push(field.name.replace(/[_-]/g, ' '));

    // Custom widgets (div role="radio"/"checkbox") carry their own visible
    // text as textContent rather than any form attribute — native inputs are
    // always empty here, so this is a no-op for them. This MUST be checked
    // before the "previous sibling" fallback below: option rows sit as
    // siblings of each other, and falling back to the previous sibling's
    // text would steal the *neighboring option's* label instead of this
    // element's own.
    if (parts.length === 0 && field.tagName !== 'INPUT' && field.tagName !== 'TEXTAREA' && field.tagName !== 'SELECT') {
      const ownText = field.textContent?.trim();
      if (ownText && ownText.length < 200) parts.push(ownText);
    }

    // Fall back to preceding text (common in table/div-based forms without <label>).
    if (parts.length === 0) {
      const prev = field.previousElementSibling;
      if (prev && prev.textContent.trim().length < 200) parts.push(prev.textContent);
    }

    return parts.filter(Boolean).join(' ').trim();
  }

  // Quiz UIs rarely use <fieldset><legend> — the question is usually just a
  // heading/paragraph rendered above a list of option rows.
  function getGroupQuestionText(groupFields) {
    const fieldset = groupFields[0].closest('fieldset');
    const legend = fieldset?.querySelector('legend');
    if (legend?.textContent.trim()) return legend.textContent;

    const describedBy = groupFields[0].getAttribute('aria-describedby');
    if (describedBy) {
      const described = describedBy
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .filter(Boolean)
        .join(' ');
      if (described.trim()) return described;
    }

    const optionTexts = new Set(groupFields.map((f) => normalize(getFieldLabelText(f))));
    return findNearbyHeadingText(groupFields[0], optionTexts);
  }

  function resolveTemplate(template, variables) {
    return template.replace(/\{\{\s*([a-zA-Z0-9_ ]+)\s*\}\}/g, (match, name) => {
      const key = name.trim().toLowerCase();
      const found = variables.find((v) => v.name.trim().toLowerCase() === key);
      return found ? found.value : match;
    });
  }

  function resolveAnswer(question, variables) {
    if (question.answerType === 'fill_blank') {
      return resolveTemplate(question.answer, variables);
    }
    return question.answer;
  }

  function dispatchInputEvents(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  // Always returns the closest question + its score, regardless of whether
  // it clears the threshold — findBestMatch below applies the threshold;
  // this raw version exists so debug logging can show near-misses too.
  function scoreAgainstQuestions(labelText, questions) {
    let best = null;
    let bestScore = 0;
    for (const q of questions) {
      const score = similarity(labelText, q.question);
      if (score > bestScore) {
        bestScore = score;
        best = q;
      }
    }
    return { best, bestScore };
  }

  function findBestMatch(labelText, questions, threshold) {
    const { best, bestScore } = scoreAgainstQuestions(labelText, questions);
    return bestScore >= threshold ? best : null;
  }

  const FILLR_DEBUG = true; // set to false to quiet the console once matching is dialed in
  function debugLog(...args) {
    if (FILLR_DEBUG) console.log('[Fillr]', ...args);
  }

  function isVisible(el) {
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function collectFillableFields() {
    const selector =
      'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=file]):not([disabled]), textarea:not([disabled]), select:not([disabled])';
    return Array.from(document.querySelectorAll(selector)).filter(isVisible);
  }

  // Buttons that read like page/quiz navigation rather than an answer choice
  // — used to keep Next/Back/Submit out of the plain-<button> option fallback
  // below (matching is intentionally broader than NEXT/STOP_BUTTON_PATTERN,
  // since here a false positive means clicking a nav control as if it were
  // an answer, not just failing to find Next).
  const NAV_BUTTON_TEXT_PATTERN =
    /^(next|continue|back|previous|prev|skip|submit|finish|done|complete|see results|view results|start|begin|close|cancel)\b/i;

  // Many quiz/LMS UIs render options as styled <div role="radio">/
  // role="checkbox"> elements with a click handler instead of real <input>
  // elements — native-only detection misses them entirely. Skip any that
  // wrap a real input/select/textarea so we don't double-count the same option.
  function collectRoleBasedChoiceElements() {
    const selector = '[role="radio"]:not([aria-disabled="true"]), [role="checkbox"]:not([aria-disabled="true"])';
    return Array.from(document.querySelectorAll(selector))
      .filter(isVisible)
      .filter((el) => !el.querySelector('input, select, textarea'));
  }

  // Some UIs go further and use a plain <button> with no ARIA role at all as
  // the option row. Only treated as an answer option when it has 2+ sibling
  // <button>s under the same parent AND none of them read like a navigation
  // control — otherwise ordinary page buttons (including Next/Submit) would
  // get swept in and clicked as if they were an answer.
  function collectButtonBasedChoiceElements() {
    const siblingGroups = new Map();
    document.querySelectorAll('button').forEach((btn) => {
      if (!btn.parentElement) return;
      if (!siblingGroups.has(btn.parentElement)) siblingGroups.set(btn.parentElement, []);
      siblingGroups.get(btn.parentElement).push(btn);
    });

    const result = [];
    for (const buttons of siblingGroups.values()) {
      if (buttons.length < 2) continue;
      const looksLikeNav = buttons.some((b) => NAV_BUTTON_TEXT_PATTERN.test((b.textContent || '').trim()));
      if (looksLikeNav) continue;
      buttons.filter(isVisible).forEach((b) => result.push(b));
    }
    return result;
  }

  function collectCustomChoiceElements() {
    return [...collectRoleBasedChoiceElements(), ...collectButtonBasedChoiceElements()];
  }

  function isChoiceChecked(field) {
    if (field.tagName === 'INPUT') return field.checked;
    const ariaChecked = field.getAttribute('aria-checked');
    if (ariaChecked !== null) return ariaChecked === 'true';
    return false;
  }

  function selectChoice(field) {
    if (field.tagName === 'INPUT') {
      field.checked = true;
      dispatchInputEvents(field);
    } else {
      // Custom widgets are driven by click handlers, not a `checked` property.
      field.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      field.click();
      field.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    }
  }

  function choiceFieldType(field) {
    return field.tagName === 'INPUT' ? field.type : field.getAttribute('role');
  }

  function fillTextLike(field, value) {
    const setter = Object.getOwnPropertyDescriptor(
      field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
      'value'
    )?.set;
    if (setter) {
      setter.call(field, value);
    } else {
      field.value = value;
    }
    dispatchInputEvents(field);
  }

  function fillSelect(field, value) {
    const options = Array.from(field.options);
    const match =
      options.find((o) => normalize(o.textContent) === normalize(value)) ||
      options.find((o) => normalize(o.textContent).includes(normalize(value))) ||
      options.find((o) => normalize(o.value) === normalize(value));
    if (!match) return false;
    field.value = match.value;
    dispatchInputEvents(field);
    return true;
  }

  // Picks the option whose text best matches the stored answer — not the
  // first substring hit — so a correct match survives options being
  // reordered/jumbled between attempts, and near-duplicate option text
  // ("Text Markup Language" vs "HyperText Markup Language") doesn't
  // false-match on a weaker substring check.
  function fillRadioOrCheckboxGroup(fields, rawValue) {
    // Support a comma/newline-separated answer for checkbox groups with more
    // than one correct option; a single radio group just uses the one value.
    const values = rawValue
      .split(/[\n,]/)
      .map((v) => v.trim())
      .filter(Boolean);
    if (values.length === 0) return false;

    const isCheckboxGroup = ['checkbox'].includes(choiceFieldType(fields[0]));
    let filled = false;

    for (const value of values) {
      let best = null;
      let bestScore = 0;
      for (const field of fields) {
        const labelText = getFieldLabelText(field);
        const exact = normalize(labelText) === normalize(value);
        const score = exact ? 1 : similarity(labelText, value);
        if (score > bestScore) {
          bestScore = score;
          best = field;
        }
      }

      if (best && bestScore >= 0.5 && !isChoiceChecked(best)) {
        selectChoice(best);
        filled = true;
      }

      if (!isCheckboxGroup) break; // radio groups only ever need the one match
    }

    return filled;
  }

  // Groups native radio/checkbox inputs by their shared `name`, and custom
  // role="radio"/"checkbox" widgets by their nearest radiogroup/group
  // ancestor (falling back to their immediate parent element).
  function groupChoiceFields(nativeFields, customFields) {
    const groups = new Map();

    for (const field of nativeFields) {
      if (field.type !== 'radio' && field.type !== 'checkbox') continue;
      const key = `native:${field.name || `__unnamed_${field.type}_${groups.size}`}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(field);
    }

    for (const field of customFields) {
      const container =
        field.closest('[role="radiogroup"], [role="group"], [role="listbox"]') || field.parentElement;
      if (!groups.has(container)) groups.set(container, []);
      groups.get(container).push(field);
    }

    return groups;
  }

  async function runAutofill() {
    const response = await chrome.runtime.sendMessage({ type: 'GET_STATE' });
    if (!response.ok) throw new Error(response.error);

    const { personalQuestions, variables } = response.result;
    if (!personalQuestions || personalQuestions.length === 0) {
      return {
        filled: 0,
        unmatched: [],
        message: 'No saved questions to match against. Add some in the popup first.',
      };
    }

    const nativeFields = collectFillableFields();
    const customChoiceFields = collectCustomChoiceElements();
    const allFields = [...nativeFields, ...customChoiceFields];
    const radioCheckboxGroups = groupChoiceFields(nativeFields, customChoiceFields);
    const handledFields = new Set();
    let filledCount = 0;
    const unmatched = [];

    debugLog(
      `detected ${nativeFields.length} native field(s), ${customChoiceFields.length} custom choice element(s), ${radioCheckboxGroups.size} group(s)`
    );

    // Radio/checkbox groups: match the group's legend/name against questions,
    // then match the answer text against individual option labels.
    for (const [, groupFields] of radioCheckboxGroups) {
      groupFields.forEach((f) => handledFields.add(f));
      const groupLabelText =
        getGroupQuestionText(groupFields) ||
        (groupFields[0].name ? groupFields[0].name.replace(/[_-]/g, ' ') : '');
      const { best, bestScore } = scoreAgainstQuestions(groupLabelText, personalQuestions);
      const match = bestScore >= 0.3 ? best : null;

      debugLog('group', {
        extractedQuestionText: groupLabelText,
        optionCount: groupFields.length,
        optionLabels: groupFields.map((f) => getFieldLabelText(f)),
        closestSavedQuestion: best?.question,
        score: Number(bestScore.toFixed(2)),
        matched: !!match,
      });

      if (!match) {
        if (groupLabelText.trim()) unmatched.push(groupLabelText.trim());
        continue;
      }
      const answer = resolveAnswer(match, variables || []);
      if (fillRadioOrCheckboxGroup(groupFields, answer)) filledCount += 1;
    }

    for (const field of allFields) {
      if (handledFields.has(field)) continue;

      const labelText = getFieldLabelText(field, { preferNearbyHeading: true });
      if (!labelText) continue;

      const { best, bestScore } = scoreAgainstQuestions(labelText, personalQuestions);
      const match = bestScore >= 0.3 ? best : null;
      debugLog('field', {
        tag: field.tagName.toLowerCase(),
        extractedText: labelText,
        closestSavedQuestion: best?.question,
        score: Number(bestScore.toFixed(2)),
        matched: !!match,
      });
      if (!match) continue; // plain fields with no match are usually unrelated page chrome, not "questions"

      const answer = resolveAnswer(match, variables || []);
      const tag = field.tagName.toLowerCase();

      if (tag === 'select') {
        if (fillSelect(field, answer)) filledCount += 1;
      } else {
        fillTextLike(field, answer);
        filledCount += 1;
      }
    }

    return {
      filled: filledCount,
      unmatched,
      message:
        filledCount > 0
          ? `Filled ${filledCount} field${filledCount === 1 ? '' : 's'}.`
          : 'No matching fields found on this page.',
    };
  }

  const NEXT_BUTTON_PATTERN = /^(next|continue)\b/i;
  // Deliberately NOT auto-clicked — reaching one of these ends the loop so
  // the actual submission stays a decision the user makes themselves.
  const STOP_BUTTON_PATTERN = /^(submit|finish|done|complete|see results|view results|end quiz|end test)\b/i;

  function findActionButton(pattern) {
    const candidates = Array.from(
      document.querySelectorAll('button, [role="button"], a, input[type="submit"], input[type="button"]')
    ).filter(
      (el) => isVisible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true'
    );
    return candidates.find((el) => {
      const text = (el.textContent || el.value || el.getAttribute('aria-label') || '').trim();
      return text && pattern.test(text);
    });
  }

  function pageFingerprint() {
    // Many quiz UIs keep every question in the DOM and just toggle
    // display:none between them (rather than swapping content), so this
    // must only look at currently-visible headings — otherwise the
    // fingerprint never changes across a Next click and the loop wrongly
    // thinks it's stuck.
    return Array.from(document.querySelectorAll(HEADING_SELECTOR))
      .filter(isVisible)
      .slice(0, 5)
      .map((el) => el.textContent.trim())
      .join('|')
      .slice(0, 400);
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // Repeatedly runs autofill on the current question, clicks "Next"/"Continue"
  // if present, and repeats — stopping (without clicking) as soon as it sees
  // a Submit/Finish-style button, can't find a Next button, or the page stops
  // changing. Returns a summary so the popup can show what got skipped.
  async function runAutofillLoop() {
    const MAX_ITERATIONS = 50;
    let pagesVisited = 0;
    let totalFilled = 0;
    const unanswered = [];
    let stoppedReason = 'max_iterations';

    for (let i = 0; i < MAX_ITERATIONS; i += 1) {
      const before = pageFingerprint();
      const pageResult = await runAutofill();
      pagesVisited += 1;
      totalFilled += pageResult.filled;
      unanswered.push(...pageResult.unmatched);

      const nextBtn = findActionButton(NEXT_BUTTON_PATTERN);
      if (nextBtn) {
        nextBtn.click();
        await wait(600);
        if (pageFingerprint() === before) {
          stoppedReason = 'stuck';
          break;
        }
        continue;
      }

      const stopBtn = findActionButton(STOP_BUTTON_PATTERN);
      stoppedReason = stopBtn ? 'reached_submit' : 'no_next_button';
      break;
    }

    return { pagesVisited, filled: totalFilled, unanswered, stoppedReason };
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'FILLR_RUN_AUTOFILL') {
      runAutofill()
        .then((result) => sendResponse({ ok: true, result }))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }
    if (message.type === 'FILLR_RUN_AUTOFILL_LOOP') {
      runAutofillLoop()
        .then((result) => sendResponse({ ok: true, result }))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }
    return undefined;
  });
})();
