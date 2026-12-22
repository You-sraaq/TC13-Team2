import { useEffect, useMemo, useState } from "react";
import { api, errorText, formatDateTime, fullName, get, useApi } from "../api.js";
import "../styles/hr-dashboard.css";
import "../styles/hr-candidates.css";
import "../styles/evaluator.css";

const TYPE_TEXT = { HR: "HR interview", TECHNICAL: "Technical interview", TEST: "Test", MANAGER: "Manager interview" };

/** The evaluator's own assignment in an interview. */
const mineIn = (interview, user) => interview.assignments.find((a) => a.evaluator.id === user.id);

function pillOf(interview, user) {
  if (mineIn(interview, user)?.isEvaluated) return { text: "Done", tone: "done" };
  if (interview.status === "CANCELLED") return { text: "Cancelled", tone: "pending" };
  if (interview.status === "PROPOSED") return { text: "Waiting for candidate", tone: "pending" };
  if (interview.status === "TO_RESCHEDULE") return { text: "To reschedule", tone: "pending" };
  return { text: "Pending", tone: "pending" };
}

export default function EvaluatorDashboard({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState("interviews");
  // Interview being scored: { interview, assignment } with the criteria given to this evaluator.
  const [activeReport, setActiveReport] = useState(null);
  const [viewReport, setViewReport] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [scores, setScores] = useState({});
  const [overall, setOverall] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const list = useApi(() => get("/interviews?limit=100"));
  const interviews = useMemo(() => list.data ?? [], [list.data]);

  useEffect(() => {
    if (!viewReport) return;
    function onKeyDown(e) {
      if (e.key === "Escape") setViewReport(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewReport]);

  async function loadDetail(item) {
    const interview = await get(`/interviews/${item.id}`);
    return { interview, assignment: mineIn(interview, user) };
  }

  async function openReportModal(item) {
    setError("");
    try {
      const detail = await loadDetail(item);
      const saved = detail.assignment.evaluation;
      const initial = {};
      for (const criterion of detail.assignment.criteria) {
        const score = saved?.scores.find((s) => s.criterionId === criterion.id);
        initial[criterion.id] = { value: score ? String(score.value) : "", comment: score?.comment ?? "" };
      }
      setScores(initial);
      setOverall(saved?.comment ?? "");
      setActiveReport(detail);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function openViewReport(item) {
    try {
      setViewReport(await loadDetail(item));
    } catch (err) {
      setError(errorText(err));
    }
  }

  function handleScoreChange(id, field, value) {
    setScores((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
    if (error) setError("");
  }

  /** Saves the scores filled so far; with `submit`, every criterion must be scored and the evaluation is sent. */
  async function saveReport(submit) {
    const { interview, assignment } = activeReport;
    const filled = assignment.criteria.filter((c) => scores[c.id].value);
    if (filled.some((c) => !scores[c.id].comment.trim())) {
      return setError("Please add a short comment for each score.");
    }
    if (submit) {
      const missing = assignment.criteria.find((c) => !scores[c.id].value);
      if (missing) return setError(`Please score "${missing.name}".`);
      if (!overall.trim()) return setError("Please write your overall opinion.");
    }
    setSaving(true);
    try {
      await api(`/interviews/${interview.id}/evaluation`, {
        method: "PUT",
        body: {
          comment: overall.trim() || null,
          scores: filled.map((c) => ({
            criterionId: c.id,
            value: Number(scores[c.id].value),
            comment: scores[c.id].comment.trim(),
          })),
        },
      });
      if (submit) await api(`/interviews/${interview.id}/evaluation/submit`, { method: "POST" });
      setActiveReport(null);
      list.reload();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  const submittedReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return interviews.filter(
      (item) =>
        mineIn(item, user)?.isEvaluated &&
        (!q || fullName(item.application.candidate).toLowerCase().includes(q))
    );
  }, [interviews, searchQuery, user]);

  return (
    <div className="hr-shell">
      <div className="hr-layout">
        <aside className="hr-sidebar" aria-label="Evaluator navigation">
          <div className="hr-profile">
            <div className="hr-avatar" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="8.5" r="4" fill="#ef5b4c" />
                <path
                  d="M5 19.5c0-3.3 3.1-5.5 7-5.5s7 2.2 7 5.5"
                  fill="#ef5b4c"
                />
              </svg>
            </div>
            <p className="hr-profile-name">{user?.name}</p>
            <p className="hr-profile-dept">{user?.roleLabel}</p>
          </div>

          <nav className="hr-nav">
            <button
              type="button"
              className={`hr-nav-item ${activeTab === "interviews" ? "is-active" : ""}`}
              onClick={() => setActiveTab("interviews")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </svg>
              <span>My Interviews</span>
            </button>

            <button
              type="button"
              className={`hr-nav-item ${activeTab === "reports" ? "is-active" : ""}`}
              onClick={() => setActiveTab("reports")}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 2.5L20 7v10l-8 4.5L4 17V7l8-4.5z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                <path
                  d="M4 7l8 4.5L20 7M12 11.5V21.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Submitted Reports</span>
            </button>
          </nav>

          <button type="button" className="hr-logout-btn" onClick={onLogout}>
            Log out
          </button>
        </aside>

        <main className="hr-main">
          <header className="eval-header">
            <h1 className="hr-title">
              {activeTab === "reports" ? "Submitted Reports" : "My interviews"}
            </h1>
            <button
              type="button"
              className="eval-bell-btn"
              aria-label="Notifications"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9zm-4.27 13a2 2 0 0 1-3.46 0"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="eval-bell-dot" aria-hidden="true" />
            </button>
          </header>

          {error && !activeReport ? (
            <p className="dx-banner" role="alert">
              {error}
            </p>
          ) : null}
          {list.error ? (
            <p className="dx-banner" role="alert">
              {list.error}
            </p>
          ) : null}

          {activeTab === "interviews" ? (
            <div className="hr-candidates-list" role="list">
              {!list.loading && !interviews.length ? <p className="dx-info">No interview assigned to you yet.</p> : null}
              {interviews.map((item) => {
                const pill = pillOf(item, user);
                const canWrite = item.status === "CONFIRMED" && !mineIn(item, user)?.isEvaluated;
                return (
                  <article key={item.id} className="eval-card" role="listitem">
                    <div className="hr-candidate-name-col">
                      <p className="hr-candidate-name">{fullName(item.application.candidate)}</p>
                      <p className="eval-subtitle">
                        {TYPE_TEXT[item.type]} · {formatDateTime(item.startsAt)} · {item.place}
                        <br />
                        {item.application.offer.title}
                      </p>
                    </div>

                    <div className="eval-actions">
                      {canWrite ? (
                        <button type="button" className="eval-write-btn" onClick={() => openReportModal(item)}>
                          Write Report
                        </button>
                      ) : null}
                      <span className={`eval-status-pill eval-status-pill--${pill.tone}`}>{pill.text}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="hr-table-card">
              <div className="eval-reports-toolbar">
                <input
                  type="search"
                  className="hr-search-input"
                  placeholder="Search"
                  aria-label="Search submitted reports by name"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="hr-table-scroll">
                <table className="hr-table">
                  <thead>
                    <tr>
                      <th>Candidate</th>
                      <th className="is-center">Date</th>
                      <th className="is-right">Report</th>
                    </tr>
                  </thead>
                  <tbody>
                    {submittedReports.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="hr-empty-row">
                          No submitted reports found.
                        </td>
                      </tr>
                    ) : (
                      submittedReports.map((item) => (
                        <tr key={item.id}>
                          <td className="hr-cell-strong">{fullName(item.application.candidate)}</td>
                          <td className="is-center">{formatDateTime(item.startsAt)}</td>
                          <td className="is-right">
                            <button
                              type="button"
                              className="hr-candidate-btn hr-candidate-btn--report"
                              onClick={() => openViewReport(item)}
                            >
                              Report
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {activeReport ? (
        <div
          className="eval-modal-backdrop"
          role="presentation"
          onClick={() => setActiveReport(null)}
        >
          <div
            className="eval-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`Write report for ${fullName(activeReport.interview.application.candidate)}`}
            onClick={(e) => e.stopPropagation()}
          >
            <form
              className="eval-modal-form"
              onSubmit={(e) => {
                e.preventDefault();
                saveReport(true);
              }}
              noValidate
            >
              <p className="eval-field-label">
                {fullName(activeReport.interview.application.candidate)} · {TYPE_TEXT[activeReport.interview.type]}
                {activeReport.interview.documents?.length ? (
                  <>
                    {" · "}
                    <a href={`/api/documents/${activeReport.interview.documents[0].id}/file`} target="_blank" rel="noreferrer">
                      Open CV
                    </a>
                  </>
                ) : null}
              </p>
              {activeReport.assignment.criteria.map((criterion) => (
                <div key={criterion.id} className="eval-field">
                  <label htmlFor={`eval-${criterion.id}`} className="eval-field-label">
                    {criterion.name} <span className="dx-muted">(weight {criterion.weight})</span>
                  </label>
                  <select
                    id={`eval-${criterion.id}`}
                    className="eval-field-input"
                    value={scores[criterion.id].value}
                    onChange={(e) => handleScoreChange(criterion.id, "value", e.target.value)}
                  >
                    <option value="">Give an evaluation over 5</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n}/5
                      </option>
                    ))}
                  </select>
                  <input
                    className="eval-field-input"
                    aria-label={`Comment for ${criterion.name}`}
                    placeholder="What did you observe?"
                    value={scores[criterion.id].comment}
                    onChange={(e) => handleScoreChange(criterion.id, "comment", e.target.value)}
                  />
                </div>
              ))}
              <div className="eval-field">
                <label htmlFor="eval-overall" className="eval-field-label">
                  Overall opinion
                </label>
                <textarea
                  id="eval-overall"
                  className="eval-field-input"
                  rows={3}
                  value={overall}
                  onChange={(e) => {
                    setOverall(e.target.value);
                    if (error) setError("");
                  }}
                />
              </div>

              {error ? (
                <p className="auth-error" role="alert">
                  {error}
                </p>
              ) : null}

              <div className="eval-modal-actions">
                <button
                  type="button"
                  className="eval-btn eval-btn--cancel"
                  onClick={() => setActiveReport(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="eval-btn eval-btn--cancel"
                  disabled={saving}
                  onClick={() => saveReport(false)}
                >
                  Save draft
                </button>
                <button type="submit" className="eval-btn eval-btn--submit" disabled={saving}>
                  {saving ? "Sending…" : "Submit"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {viewReport ? (
        <div
          className="eval-modal-backdrop"
          role="presentation"
          onClick={() => setViewReport(null)}
        >
          <div
            className="hr-report-modal eval-report-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="eval-view-report-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hr-report-header">
              <span id="eval-view-report-title" className="hr-report-candidate">
                {fullName(viewReport.interview.application.candidate)}
              </span>
              <button
                type="button"
                className="hr-report-close"
                aria-label={`Close report for ${fullName(viewReport.interview.application.candidate)}`}
                onClick={() => setViewReport(null)}
              >
                ×
              </button>
            </div>

            <div className="hr-report-criteria">
              {viewReport.assignment.criteria.map(({ id: key, name: label }) => {
                const rawScore = Number(viewReport.assignment.evaluation?.scores.find((s) => s.criterionId === key)?.value ?? 0);
                const percent = Math.max(0, Math.min(100, (rawScore / 5) * 100));
                return (
                  <div key={key} className="hr-report-criterion">
                    <span className="hr-report-criterion-label">{label}</span>
                    <div
                      className="hr-report-track"
                      role="progressbar"
                      aria-label={label}
                      aria-valuemin={0}
                      aria-valuemax={5}
                      aria-valuenow={rawScore}
                    >
                      <div
                        className="hr-report-fill eval-report-fill"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <span className="hr-report-score">{rawScore}/5</span>
                  </div>
                );
              })}
            </div>
            {viewReport.assignment.evaluation?.comment ? (
              <p className="dx-info">{viewReport.assignment.evaluation.comment}</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
