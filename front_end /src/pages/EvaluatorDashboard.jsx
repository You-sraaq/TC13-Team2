import { useEffect, useMemo, useState } from "react";
import { INITIAL_INTERVIEWS } from "../data/evaluatorInterviews.js";
import "../styles/hr-dashboard.css";
import "../styles/hr-candidates.css";
import "../styles/evaluator.css";

const STORAGE_KEY = "doxa_evaluator_interviews";

const EVAL_FIELDS = [
  { key: "customerRelations", label: "Experience in customer relations" },
  { key: "crmTools", label: "CRM tools" },
  { key: "negotiation", label: "Sens of negotiation" },
  { key: "geographic", label: "Geographic availability" },
];

const EMPTY_SCORES = {
  customerRelations: "",
  crmTools: "",
  negotiation: "",
  geographic: "",
};

function loadInterviews() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return INITIAL_INTERVIEWS;
}

export default function EvaluatorDashboard({ onLogout }) {
  const [activeTab, setActiveTab] = useState("interviews");
  const [interviews, setInterviews] = useState(loadInterviews);
  const [activeReport, setActiveReport] = useState(null);
  const [viewReport, setViewReport] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [scores, setScores] = useState(EMPTY_SCORES);
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(interviews));
    } catch {
      // ignore storage errors
    }
  }, [interviews]);

  useEffect(() => {
    if (!viewReport) return;
    function onKeyDown(e) {
      if (e.key === "Escape") setViewReport(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewReport]);

  function openReportModal(item) {
    setActiveReport(item);
    setScores(item.scores ? { ...item.scores } : { ...EMPTY_SCORES });
    setError("");
  }

  function handleScoreChange(key, rawValue) {
    if (rawValue === "") {
      setScores((prev) => ({ ...prev, [key]: "" }));
      if (error) setError("");
      return;
    }
    if (!/^\d*\.?\d*$/.test(rawValue)) return;
    const num = Number(rawValue);
    if (!Number.isNaN(num) && num > 5) return;
    setScores((prev) => ({ ...prev, [key]: rawValue }));
    if (error) setError("");
  }

  function handleSaveReport(e) {
    e.preventDefault();
    for (const { key, label } of EVAL_FIELDS) {
      const raw = String(scores[key] ?? "").trim();
      const num = Number(raw);
      if (raw === "" || Number.isNaN(num) || num < 0 || num > 5) {
        setError(`Please enter a valid evaluation (0–5) for "${label}".`);
        return;
      }
    }

    const today = new Date().toLocaleDateString("en-GB");
    setInterviews((prev) =>
      prev.map((item) =>
        item.id === activeReport.id
          ? {
              ...item,
              status: "Done",
              date: item.date || today,
              scores: { ...scores },
            }
          : item
      )
    );
    setActiveReport(null);
  }

  const submittedReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return interviews.filter(
      (item) =>
        item.status === "Done" &&
        (!q || item.candidateName.toLowerCase().includes(q))
    );
  }, [interviews, searchQuery]);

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
            <p className="hr-profile-name">Nassim B.</p>
            <p className="hr-profile-dept">Department Manager</p>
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

          {activeTab === "interviews" ? (
            <div className="hr-candidates-list" role="list">
              {interviews.map((item) => (
                <article key={item.id} className="eval-card" role="listitem">
                  <div className="hr-candidate-name-col">
                    <p className="hr-candidate-name">{item.candidateName}</p>
                    {item.subtitle ? (
                      <p className="eval-subtitle">{item.subtitle}</p>
                    ) : null}
                  </div>

                  <div className="eval-actions">
                    <button
                      type="button"
                      className="eval-write-btn"
                      onClick={() => openReportModal(item)}
                    >
                      Write Report
                    </button>
                    <span
                      className={`eval-status-pill eval-status-pill--${item.status.toLowerCase()}`}
                    >
                      {item.status}
                    </span>
                  </div>
                </article>
              ))}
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
                      <th>Interviewer</th>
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
                          <td className="hr-cell-strong">{item.candidateName}</td>
                          <td className="is-center">{item.date || "3/5/2026"}</td>
                          <td className="is-right">
                            <button
                              type="button"
                              className="hr-candidate-btn hr-candidate-btn--report"
                              onClick={() => setViewReport(item)}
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
            aria-label={`Write report for ${activeReport.candidateName}`}
            onClick={(e) => e.stopPropagation()}
          >
            <form className="eval-modal-form" onSubmit={handleSaveReport} noValidate>
              {EVAL_FIELDS.map(({ key, label }) => (
                <div key={key} className="eval-field">
                  <label htmlFor={`eval-${key}`} className="eval-field-label">
                    {label}
                  </label>
                  <input
                    id={`eval-${key}`}
                    type="number"
                    min="0"
                    max="5"
                    step="0.5"
                    inputMode="decimal"
                    className="eval-field-input"
                    placeholder="Give an evaluation over 5"
                    value={scores[key]}
                    onChange={(e) => handleScoreChange(key, e.target.value)}
                  />
                </div>
              ))}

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
                <button type="submit" className="eval-btn eval-btn--submit">
                  Submit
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
                {viewReport.candidateName}
              </span>
              <button
                type="button"
                className="hr-report-close"
                aria-label={`Close report for ${viewReport.candidateName}`}
                onClick={() => setViewReport(null)}
              >
                ×
              </button>
            </div>

            <div className="hr-report-criteria">
              {EVAL_FIELDS.map(({ key, label }) => {
                const rawScore = Number(viewReport.scores?.[key] ?? 0);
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
          </div>
        </div>
      ) : null}
    </div>
  );
}
