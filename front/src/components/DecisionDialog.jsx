import { useState } from "react";
import { api, errorText, fullName, get, useApi } from "../api.js";
import { AGREEMENT_TEXT, STATUS_TEXT, VERDICT_TEXT, scoreText } from "./finalists.js";

/**
 * Final opinion of the DRH or the manager on a finalist. The DRH also records the decision.
 * Either can ask for a complementary evaluation when they disagree or lack information.
 */
export function DecisionDialog({ user, finalist, onClose, onChanged }) {
  const [verdict, setVerdict] = useState("ACCEPT");
  const [comment, setComment] = useState("");
  const [locationId, setLocationId] = useState(finalist.request.locations[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const isDrh = user.role === "DRH";
  const side = isDrh ? "DRH" : "MANAGER";

  // The form starts from the opinion already given, if any.
  const loaded = useApi(
    () =>
      get(`/applications/${finalist.applicationId}/decision`).then((data) => {
        const mine = data.opinions.find((o) => o.side === side);
        if (mine) {
          setVerdict(mine.verdict);
          setComment(mine.comment);
        }
        return data;
      }),
    [finalist.applicationId]
  );
  const decision = loaded.data;
  const shownError = error || loaded.error;

  async function run(action, success) {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      await action();
      setInfo(success);
      loaded.reload();
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const path = `/applications/${finalist.applicationId}`;
  const saveOpinion = (event) => {
    event.preventDefault();
    run(() => api(`${path}/final-opinion`, { method: "PUT", body: { verdict, comment: comment.trim() } }), "Opinion saved.");
  };
  const decide = (choice) =>
    run(
      () =>
        api(`${path}/decision`, {
          method: "POST",
          body: { decision: choice, locationId: choice === "ACCEPTED" ? locationId : undefined, reason: reason.trim() },
        }),
      choice === "ACCEPTED" ? "Candidate accepted." : "Candidate refused."
    );
  const askComplementary = () =>
    run(
      () =>
        api(`/requests/${finalist.request.id}/rounds`, {
          method: "POST",
          body: {
            reason: decision.agreement === "INSUFFICIENT_INFO" ? "INSUFFICIENT_INFO" : "DISAGREEMENT",
            note: note.trim(),
            applicationIds: [finalist.applicationId],
          },
        }),
      "Complementary evaluation requested: the coordinator will plan the interviews."
    );

  const undecided = decision?.status === "PRESELECTED";
  const roundOpen = decision?.round?.status === "OPEN";
  const closed = Boolean(finalist.request.closedAt);

  return (
    <div className="dx-backdrop" role="presentation" onClick={onClose}>
      <section className="dx-dialog" role="dialog" aria-modal="true" aria-label={`Decision for ${fullName(finalist.candidate)}`} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="dx-close" aria-label="Close" onClick={onClose}>×</button>
        <h2>{fullName(finalist.candidate)}</h2>
        <p className="dx-sub">{finalist.request.title} · Score {scoreText(finalist.average)} · Rank {finalist.rank ?? "—"}</p>

        {decision ? (
          <>
            <div className="dx-row">
              <span className={`dx-tag ${decision.status === "ACCEPTED" ? "dx-tag--green" : decision.status === "REFUSED" ? "dx-tag--red" : ""}`}>
                {STATUS_TEXT[decision.status]}{decision.hiredLocation ? ` · ${decision.hiredLocation.city}` : ""}
              </span>
              {undecided ? <span className={`dx-tag ${decision.agreement === "DISAGREEMENT" ? "dx-tag--orange" : ""}`}>{AGREEMENT_TEXT[decision.agreement]}</span> : null}
            </div>
            {decision.recommendation ? (
              <p className="dx-info">Recruiter: <b>{VERDICT_TEXT[decision.recommendation]}</b>{decision.recruiterComment ? ` — ${decision.recruiterComment}` : ""}</p>
            ) : null}
            {decision.opinions.length ? (
              <ul className="dx-list">
                {decision.opinions.map((o) => (
                  <li key={o.side}><b>{o.side === "DRH" ? "HR" : "Manager"} ({fullName(o.author)}):</b> {VERDICT_TEXT[o.verdict]} — {o.comment}</li>
                ))}
              </ul>
            ) : <p className="dx-muted">No opinion yet.</p>}

            {roundOpen ? <p className="dx-info">A complementary evaluation is in progress for this candidate.</p> : null}

            {undecided && !roundOpen && !closed ? (
              <>
                <form onSubmit={saveOpinion}>
                  <h3>Your opinion</h3>
                  <label>Verdict
                    <select value={verdict} onChange={(e) => setVerdict(e.target.value)}>
                      {Object.entries(VERDICT_TEXT).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                    </select>
                  </label>
                  <label>Comment<textarea required value={comment} onChange={(e) => setComment(e.target.value)} /></label>
                  <button type="submit" className="dx-btn" disabled={busy || !comment.trim()}>Save my opinion</button>
                </form>

                {decision.agreement === "DISAGREEMENT" || decision.agreement === "INSUFFICIENT_INFO" ? (
                  <>
                    <h3>Complementary evaluation</h3>
                    <label>Why<textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should the new interview check?" /></label>
                    <button type="button" className="dx-btn dx-btn--light" disabled={busy || !note.trim()} onClick={askComplementary}>Request a complementary evaluation</button>
                  </>
                ) : null}

                {isDrh ? (
                  <>
                    <h3>Final decision</h3>
                    <label>City of the post
                      <select value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                        {finalist.request.locations.map((l) => <option key={l.id} value={l.id}>{l.city} ({l.positions} post{l.positions > 1 ? "s" : ""})</option>)}
                      </select>
                    </label>
                    <label>Reason<input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Shared with the manager and the recruiter" /></label>
                    <div className="dx-row">
                      <button type="button" className="dx-btn dx-btn--green" disabled={busy || !reason.trim()} onClick={() => decide("ACCEPTED")}>Accept</button>
                      <button type="button" className="dx-btn dx-btn--red" disabled={busy || !reason.trim()} onClick={() => decide("REFUSED")}>Refuse</button>
                    </div>
                  </>
                ) : null}
              </>
            ) : null}
          </>
        ) : !shownError ? <p className="dx-muted">Loading…</p> : null}

        {info ? <p className="dx-info" role="status">{info}</p> : null}
        {shownError ? <p className="dx-error" role="alert">{shownError}</p> : null}
      </section>
    </div>
  );
}

/** Scores of a finalist, criterion by criterion. */
export function ReportDialog({ finalist, onClose }) {
  return (
    <div className="dx-backdrop" role="presentation" onClick={onClose}>
      <section className="dx-dialog" role="dialog" aria-modal="true" aria-label={`Report for ${fullName(finalist.candidate)}`} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="dx-close" aria-label="Close" onClick={onClose}>×</button>
        <h2>{fullName(finalist.candidate)}</h2>
        <p className="dx-sub">Weighted average {scoreText(finalist.average)}</p>
        {finalist.criteria.map((c) => (
          <div key={c.criterionId} style={{ margin: "12px 0" }}>
            <div className="dx-row" style={{ justifyContent: "space-between", margin: 0 }}>
              <b>{c.name} <span className="dx-muted">({c.level === "ESSENTIAL" ? "essential" : "trainable"}, weight {c.weight})</span></b>
              <b>{scoreText(c.average)}</b>
            </div>
            <div style={{ height: 8, borderRadius: 8, background: "#eee", overflow: "hidden" }}>
              <div style={{ width: `${((c.average ?? 0) / 5) * 100}%`, height: "100%", background: "#ea6345" }} />
            </div>
            {c.scores.map((s, i) => <p key={i} className="dx-muted" style={{ margin: "4px 0" }}>{fullName(s.evaluator)}: {s.value}/5 — {s.comment}</p>)}
          </div>
        ))}
      </section>
    </div>
  );
}
