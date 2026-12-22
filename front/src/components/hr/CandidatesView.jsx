import { useState } from "react";
import { errorText, fullName, useApi } from "../../api.js";
import { DecisionDialog, ReportDialog } from "../DecisionDialog.jsx";
import { STATUS_TEXT, loadFinalists, openResume, scoreText } from "../finalists.js";
import "../../styles/hr-candidates.css";

/** Candidates who went through the evaluation: the DRH gives an opinion and records the final decision. */
export function CandidatesView({ user }) {
  const [decisionFor, setDecisionFor] = useState(null);
  const [reportFor, setReportFor] = useState(null);
  const [resumeError, setResumeError] = useState("");
  const { data, error: loadError, loading, reload } = useApi(loadFinalists);
  const finalists = data ?? [];
  const error = resumeError || loadError;

  async function showResume(finalist) {
    try {
      setResumeError("");
      await openResume(finalist.applicationId);
    } catch (err) {
      setResumeError(errorText(err));
    }
  }

  return (
    <>
      <header className="hr-header">
        <h1 className="hr-title">Candidates</h1>
        <p className="hr-subtitle">You choose the candidates</p>
      </header>

      {error ? (
        <p className="dx-banner" role="alert">
          {error}
        </p>
      ) : null}
      {!loading && !finalists.length ? <p className="dx-info">No candidate has been evaluated yet.</p> : null}

      <div className="hr-candidates-list" role="list">
        {finalists.map((finalist, index) => (
          <article key={finalist.applicationId} className="hr-candidate-card" role="listitem">
            <div className="hr-candidate-name-col">
              {index === 0 ? <span className="hr-candidate-label">Name</span> : null}
              <p className="hr-candidate-name">{fullName(finalist.candidate)}</p>
              <span className="dx-muted">
                {finalist.request.title} · {STATUS_TEXT[finalist.status]}
                {finalist.hiredLocation ? ` (${finalist.hiredLocation.city})` : ""}
              </span>
            </div>

            <div className="hr-candidate-eval-col">
              <span className="hr-candidate-label">Assessor Evaluation</span>
              <span className="hr-candidate-score">{scoreText(finalist.average)}</span>
            </div>

            <div className="hr-candidate-actions">
              <button
                type="button"
                className="hr-candidate-btn hr-candidate-btn--note"
                onClick={() => setDecisionFor(finalist)}
              >
                Decision
              </button>
              <button
                type="button"
                className="hr-candidate-btn hr-candidate-btn--note"
                onClick={() => showResume(finalist)}
              >
                Resume
              </button>
              <button
                type="button"
                className="hr-candidate-btn hr-candidate-btn--report"
                onClick={() => setReportFor(finalist)}
              >
                Report
              </button>
            </div>
          </article>
        ))}
      </div>

      {decisionFor ? (
        <DecisionDialog user={user} finalist={decisionFor} onClose={() => setDecisionFor(null)} onChanged={reload} />
      ) : null}
      {reportFor ? <ReportDialog finalist={reportFor} onClose={() => setReportFor(null)} /> : null}
    </>
  );
}
