import { useState } from 'react';

function buildEmptyForm(defaultSetId) {
  return { question: '', answer: '', answerType: 'text', setId: defaultSetId ?? '' };
}

export default function QuestionFormModal({ initial, sets, defaultSetId, onClose, onSubmit }) {
  const [form, setForm] = useState(
    initial
      ? { ...initial, setId: initial.setId ?? '' }
      : buildEmptyForm(defaultSetId)
  );
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({ ...form, setId: form.setId === '' ? null : Number(form.setId) });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <h2>{initial ? 'Edit public question' : 'Add public question'}</h2>

        <label htmlFor="q-set">Set</label>
        <select id="q-set" value={form.setId} onChange={(e) => setForm({ ...form, setId: e.target.value })}>
          <option value="">No set</option>
          {sets.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <label htmlFor="q-question">Question</label>
        <input
          id="q-question"
          value={form.question}
          onChange={(e) => setForm({ ...form, question: e.target.value })}
          placeholder="e.g. Email Address"
          required
        />

        <label htmlFor="q-answer-type">Answer type</label>
        <select
          id="q-answer-type"
          value={form.answerType}
          onChange={(e) => setForm({ ...form, answerType: e.target.value })}
        >
          <option value="text">Plain text</option>
          <option value="fill_blank">Fill-in-the-blank (use {'{{variable}}'})</option>
        </select>

        <label htmlFor="q-answer">
          Answer{' '}
          {form.answerType === 'fill_blank' && (
            <span className="hint">
              e.g. "My name is {'{{name}}'} and I work at {'{{company}}'}"
            </span>
          )}
        </label>
        <textarea
          id="q-answer"
          value={form.answer}
          onChange={(e) => setForm({ ...form, answer: e.target.value })}
          rows={4}
          required
        />

        {error && <div className="error-banner">{error}</div>}

        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={submitting}>
            {submitting ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </div>
  );
}
