import { useEffect, useState } from "react";
import { DEFAULT_REPORT_CRITERIA } from "../../data/hrCandidates.js";

export function CandidateNoteModal({ candidate, savedNote, onClose, onSave }) {
  const [note, setNote] = useState(savedNote || "");
  const [error, setError] = useState("");

  useEffect(() => {
    setNote(savedNote || "");
    setError("");
  }, [candidate, savedNote]);

  if (!candidate) return null;

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = note.trim();
    if (!trimmed) {
      setError("Please enter a note before saving.");
      return;
    }
    onSave(candidate.id, trimmed);
  }

  return (
    <div className="hr-report-backdrop" role="presentation" onClick={onClose}>
      <div
        className="hr-report-modal hr-note-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="candidate-note-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="candidate-note-title" className="hr-modal-title">
          Candidate Note
        </h2>
        <p className="hr-modal-sub">
          {candidate.name} — Assessor Evaluation: {candidate.score}
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <textarea
            className="hr-modal-textarea"
            rows={4}
            placeholder={`Add HR note for ${candidate.name}...`}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (error) setError("");
            }}
          />
          {error ? (
            <p className="auth-error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="hr-modal-actions">
            <button type="button" className="hr-btn hr-btn--details" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="hr-btn hr-btn--primary">
              Save note
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CandidateReportModal({ candidate, onClose }) {
  useEffect(() => {
    if (!candidate) return;
    function handleKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [candidate, onClose]);

  if (!candidate) return null;

  const criteria = candidate.reportCriteria || DEFAULT_REPORT_CRITERIA;

  return (
    <div
      className="hr-report-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="hr-report-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="candidate-report-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="hr-report-header">
          <span id="candidate-report-title" className="hr-report-candidate">
            {candidate.name}
          </span>
          <button
            type="button"
            className="hr-report-close"
            aria-label={`Close report for ${candidate.name}`}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="hr-report-criteria">
          {criteria.map(({ label, score }) => {
            const percent = Math.max(0, Math.min(100, (score / 5) * 100));
            return (
              <div key={label} className="hr-report-criterion">
                <span className="hr-report-criterion-label">{label}</span>
                <div
                  className="hr-report-track"
                  role="progressbar"
                  aria-label={label}
                  aria-valuemin={0}
                  aria-valuemax={5}
                  aria-valuenow={score}
                >
                  <div
                    className="hr-report-fill"
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <span className="hr-report-score">{score}/5</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
