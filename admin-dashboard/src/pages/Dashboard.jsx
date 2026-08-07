import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../AuthContext';
import QuestionFormModal from '../components/QuestionFormModal';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [sets, setSets] = useState([]);
  const [activeSetId, setActiveSetId] = useState(null); // null = "All"
  const [newSetName, setNewSetName] = useState('');
  const [questions, setQuestions] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [modalState, setModalState] = useState(null); // null | { mode: 'create' | 'edit', question? }

  const loadSets = useCallback(async () => {
    try {
      const { sets: rows } = await api.listPublicQuestionSets();
      setSets(rows);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const loadQuestions = useCallback(async (searchTerm, setId) => {
    setLoading(true);
    setError(null);
    try {
      const { questions: rows } = await api.listPublicQuestions(searchTerm, setId || undefined);
      setQuestions(rows);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSets();
  }, [loadSets]);

  useEffect(() => {
    const timer = setTimeout(() => loadQuestions(search, activeSetId), 250);
    return () => clearTimeout(timer);
  }, [search, activeSetId, loadQuestions]);

  async function handleCreateSet(e) {
    e.preventDefault();
    if (!newSetName.trim()) return;
    try {
      await api.createPublicQuestionSet(newSetName.trim());
      setNewSetName('');
      loadSets();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteSet(id, name) {
    if (!confirm(`Delete "${name}" and every question inside it? This cannot be undone.`)) return;
    try {
      await api.deletePublicQuestionSet(id);
      if (activeSetId === id) setActiveSetId(null);
      loadSets();
      loadQuestions(search, activeSetId === id ? null : activeSetId);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleCreate(form) {
    await api.createPublicQuestion(form);
    setModalState(null);
    loadSets();
    loadQuestions(search, activeSetId);
  }

  async function handleUpdate(id, form) {
    await api.updatePublicQuestion(id, form);
    setModalState(null);
    loadSets();
    loadQuestions(search, activeSetId);
  }

  async function handleDelete(id) {
    if (!confirm('Delete this public question? This cannot be undone.')) return;
    await api.deletePublicQuestion(id);
    loadSets();
    loadQuestions(search, activeSetId);
  }

  return (
    <div className="dashboard">
      <header className="topbar">
        <h1>Fillr Admin</h1>
        <div className="topbar-right">
          <span>{user?.email}</span>
          <button className="secondary" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      <main className="dashboard-body">
        <aside className="sets-sidebar">
          <div className="section-title">Sets</div>
          <button
            className={`set-item ${activeSetId === null ? 'active' : ''}`}
            onClick={() => setActiveSetId(null)}
          >
            All questions
          </button>
          {sets.map((s) => (
            <div key={s.id} className={`set-item-row ${activeSetId === s.id ? 'active' : ''}`}>
              <button className="set-item" onClick={() => setActiveSetId(s.id)}>
                {s.name} <span className="muted">({s.questionCount})</span>
              </button>
              <button className="link danger set-delete" onClick={() => handleDeleteSet(s.id, s.name)}>
                ✕
              </button>
            </div>
          ))}
          <form className="new-set-form" onSubmit={handleCreateSet}>
            <input
              placeholder="New set name…"
              value={newSetName}
              onChange={(e) => setNewSetName(e.target.value)}
            />
            <button type="submit">Add</button>
          </form>
        </aside>

        <section className="questions-section">
          <div className="toolbar">
            <input
              className="search-input"
              placeholder="Search public questions…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button onClick={() => setModalState({ mode: 'create' })}>+ Add public question</button>
          </div>

          {error && <div className="error-banner">{error}</div>}

          {loading ? (
            <p className="muted">Loading…</p>
          ) : questions.length === 0 ? (
            <p className="muted">No public questions{activeSetId ? ' in this set' : ''} yet.</p>
          ) : (
            <table className="question-table">
              <thead>
                <tr>
                  <th>Question</th>
                  <th>Answer</th>
                  <th>Type</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {questions.map((q) => (
                  <tr key={q.id}>
                    <td>{q.question}</td>
                    <td className="answer-cell">{q.answer}</td>
                    <td>
                      <span className={`badge ${q.answerType}`}>
                        {q.answerType === 'fill_blank' ? 'Fill-in-blank' : 'Text'}
                      </span>
                    </td>
                    <td className="row-actions">
                      <button className="link" onClick={() => setModalState({ mode: 'edit', question: q })}>
                        Edit
                      </button>
                      <button className="link danger" onClick={() => handleDelete(q.id)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </main>

      {modalState && (
        <QuestionFormModal
          initial={modalState.mode === 'edit' ? modalState.question : null}
          sets={sets}
          defaultSetId={activeSetId}
          onClose={() => setModalState(null)}
          onSubmit={(form) =>
            modalState.mode === 'edit' ? handleUpdate(modalState.question.id, form) : handleCreate(form)
          }
        />
      )}
    </div>
  );
}
