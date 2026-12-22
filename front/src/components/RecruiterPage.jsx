import { useMemo, useState } from "react";
import { api, documentUrl, errorText, fullName, get, useApi } from "../api.js";
import managerBackground from "../assets/requests-background.svg";
import badgeIcon from "../assets/badge-icon.svg";
import chatbotBotIcon from "../assets/chatbot-bot.svg";

/**
 * Recruiter dashboard. "Offer and channels": for an approved request, the job profile and the
 * search channels go to HR for approval, then the offer is published. "Applications": the
 * recruiter keeps (Yes) or refuses (NO) each application, helped by the agent's suggestions.
 */
const RECRUITER_TABS = ["Offer and channels", "Applications"];
const CHANNELS = [
  ["INTERNAL", "Internal posting"],
  ["JOB_PLATFORM", "Job boards"],
  ["PROFESSIONAL_NETWORK", "Professional networks"],
  ["AGENCY", "Recruitment firm"],
];
const DOCUMENTS = [
  ["CV", "CV"],
  ["COVER_LETTER", "Cover letter"],
  ["DIPLOMA", "Diploma"],
  ["CERTIFICATE", "Certificate"],
  ["PORTFOLIO", "Portfolio"],
];
const DOCUMENT_TEXT = Object.fromEntries(DOCUMENTS);
const STEP_TEXT = {
  DRAFT: "Not sent yet",
  SUBMITTED: "Waiting for HR approval",
  RETURNED: "Returned by HR",
  APPROVED: "Approved by HR",
};
const APPLICATION_TEXT = { RECEIVED: "", PRESELECTED: "Kept", ACCEPTED: "Hired", REFUSED: "Refused" };

const names = (skills, level) =>
  skills
    .filter((s) => s.level === level)
    .map((s) => s.name)
    .join(", ");
const splitList = (text) => [...new Set(text.split(",").map((s) => s.trim()).filter(Boolean))];

/** Everything the offer form needs for one request: profile, strategy and offer. */
async function loadRecruitment(request) {
  const [profile, strategy, offers] = await Promise.all([
    get(`/requests/${request.id}/profile`),
    get(`/requests/${request.id}/strategy`),
    get(`/offers?requestId=${request.id}`),
  ]);
  return { request, profile: profile.latest, strategy, offer: offers[0] ?? null };
}

function formFrom({ request, profile, strategy, offer }) {
  const skills = profile?.skills ?? request.skills;
  return {
    title: offer?.title ?? profile?.title ?? request.title,
    essential: names(skills, "ESSENTIAL"),
    trainable: names(skills, "TRAINABLE"),
    qualifications: (profile?.qualifications ?? []).join(", "),
    channels: strategy?.channels ?? ["INTERNAL", "JOB_PLATFORM", "PROFESSIONAL_NETWORK"],
    agencyName: strategy?.agencyName ?? "",
    justification: strategy?.justification ?? "",
    documents: offer?.requiredDocuments ?? ["CV"],
    content: offer?.content ?? "",
    conditions: offer?.conditions ?? "",
  };
}

function OfferForm({ data, onChanged }) {
  const { request, profile, strategy, offer } = data;
  const [form, setForm] = useState(() => formFrom(data));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const profileOpen = !profile || ["DRAFT", "RETURNED"].includes(profile.status);
  const strategyOpen = !strategy || ["DRAFT", "RETURNED"].includes(strategy.status);
  const readyToPublish = profile?.status === "APPROVED" && strategy?.status === "APPROVED";
  const published = offer && offer.status !== "DRAFT";

  const update = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    setMessage("");
    setError("");
  };
  const toggle = (field, value, checked) =>
    update(field, checked ? [...form[field], value] : form[field].filter((v) => v !== value));

  async function run(action, success) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
      setMessage(success);
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function sendToHr(event) {
    event.preventDefault();
    run(async () => {
      if (profileOpen) {
        const essential = splitList(form.essential).map((name) => ({ name, level: "ESSENTIAL" }));
        const taken = new Set(essential.map((s) => s.name.toLowerCase()));
        const trainable = splitList(form.trainable)
          .filter((name) => !taken.has(name.toLowerCase()))
          .map((name) => ({ name, level: "TRAINABLE" }));
        await api(`/requests/${request.id}/profile`, {
          method: "PATCH",
          body: {
            title: form.title.trim(),
            qualifications: splitList(form.qualifications),
            skills: [...essential, ...trainable],
          },
        });
        await api(`/requests/${request.id}/profile/submit`, { method: "POST" });
      }
      if (strategyOpen) {
        const agency = form.channels.includes("AGENCY");
        await api(`/requests/${request.id}/strategy`, {
          method: "PUT",
          body: {
            channels: form.channels,
            justification: form.justification.trim(),
            agencyName: agency ? form.agencyName.trim() : null,
          },
        });
        await api(`/requests/${request.id}/strategy/submit`, { method: "POST" });
      }
    }, "Sent to HR for approval.");
  }

  function publish() {
    run(async () => {
      const saved = await api(`/requests/${request.id}/offer`, {
        method: "PUT",
        body: {
          title: form.title.trim(),
          content: form.content.trim(),
          conditions: form.conditions.trim(),
          requiredDocuments: form.documents,
        },
      });
      await api(`/offers/${saved.data.id}/publish`, { method: "POST" });
    }, "Offer published.");
  }

  const reasonOf = (item) => (item?.status === "RETURNED" ? item.lastDecision?.reason : null);

  return (
    <form className="recruiter-offer-form" onSubmit={sendToHr}>
      <p className="dx-info" style={{ gridColumn: "1 / -1" }}>
        Profile: <b>{STEP_TEXT[profile?.status] ?? "Not sent yet"}</b> · Channels:{" "}
        <b>{STEP_TEXT[strategy?.status] ?? "Not sent yet"}</b> · Offer:{" "}
        <b>{published ? `Published (${offer.status.toLowerCase()})` : "Not published"}</b>
        {reasonOf(profile) ? <><br />HR on the profile: {reasonOf(profile)}</> : null}
        {reasonOf(strategy) ? <><br />HR on the channels: {reasonOf(strategy)}</> : null}
      </p>
      <label className="recruiter-offer-field">
        Job Title
        <input required value={form.title} disabled={published} onChange={(e) => update("title", e.target.value)} />
      </label>
      <label className="recruiter-offer-field">
        Location
        <input readOnly value={request.locations.map((l) => `${l.city} (${l.positions})`).join(", ")} />
      </label>
      <label className="recruiter-offer-field">
        Essential skills
        <input required value={form.essential} disabled={!profileOpen} onChange={(e) => update("essential", e.target.value)} />
      </label>
      <label className="recruiter-offer-field">
        Skills we can teach
        <input value={form.trainable} disabled={!profileOpen} onChange={(e) => update("trainable", e.target.value)} />
      </label>
      <label className="recruiter-offer-field">
        Qualifications (diplomas…)
        <input
          required
          value={form.qualifications}
          disabled={!profileOpen}
          placeholder="Licence en informatique, …"
          onChange={(e) => update("qualifications", e.target.value)}
        />
      </label>
      <label className="recruiter-offer-field">
        Positions
        <input readOnly value={request.positions} />
      </label>
      <fieldset className="recruiter-channel-field">
        <legend>Search channels</legend>
        {CHANNELS.map(([value, label]) => (
          <label key={value}>
            <input
              type="checkbox"
              disabled={!strategyOpen}
              checked={form.channels.includes(value)}
              onChange={(e) => toggle("channels", value, e.target.checked)}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      {form.channels.includes("AGENCY") ? (
        <label className="recruiter-offer-field">
          Recruitment firm name
          <input required value={form.agencyName} disabled={!strategyOpen} onChange={(e) => update("agencyName", e.target.value)} />
        </label>
      ) : null}
      <label className="recruiter-offer-field">
        Why these channels
        <input required value={form.justification} disabled={!strategyOpen} onChange={(e) => update("justification", e.target.value)} />
      </label>
      <fieldset className="recruiter-channel-field">
        <legend>Required documents</legend>
        {DOCUMENTS.map(([value, label]) => (
          <label key={value}>
            <input
              type="checkbox"
              disabled={value === "CV" || published}
              checked={form.documents.includes(value)}
              onChange={(e) => toggle("documents", value, e.target.checked)}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      {readyToPublish ? (
        <>
          <label className="recruiter-offer-field">
            Offer text
            <textarea rows={5} required value={form.content} disabled={published} onChange={(e) => update("content", e.target.value)} />
          </label>
          <label className="recruiter-offer-field">
            Conditions (contract, start date…)
            <input required value={form.conditions} disabled={published} onChange={(e) => update("conditions", e.target.value)} />
          </label>
        </>
      ) : null}

      {error ? (
        <p className="dx-error" role="alert" style={{ gridColumn: "1 / -1" }}>
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="dx-info" role="status" style={{ gridColumn: "1 / -1" }}>
          {message}
        </p>
      ) : null}

      {profileOpen || strategyOpen ? (
        <button className="recruiter-submit-offer" type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send to HR for approval"}
        </button>
      ) : readyToPublish && !published ? (
        <button
          className="recruiter-submit-offer"
          type="button"
          disabled={busy || !form.content.trim() || !form.conditions.trim()}
          onClick={publish}
        >
          {busy ? "Publishing…" : "Publish the offer"}
        </button>
      ) : (
        <button className="recruiter-submit-offer" type="button" disabled>
          {published ? "Offer published" : "Sent to HR for approval"}
        </button>
      )}
    </form>
  );
}

function OfferTab() {
  const [requestId, setRequestId] = useState("");
  const requests = useApi(() => get("/requests?status=APPROVED&limit=100"));
  const open = (requests.data ?? []).filter((r) => !r.closedAt);
  const selected = open.find((r) => r.id === requestId) ?? open[0];
  const recruitment = useApi(() => (selected ? loadRecruitment(selected) : Promise.resolve(null)), [selected?.id]);

  if (requests.error) return <p className="dx-banner">{requests.error}</p>;
  if (!requests.loading && !open.length) return <p className="dx-info">No approved request to recruit for yet.</p>;
  return (
    <>
      <div className="dx-row">
        <select className="dx-select" aria-label="Request" value={selected?.id ?? ""} onChange={(e) => setRequestId(e.target.value)}>
          {open.map((r) => (
            <option key={r.id} value={r.id}>
              {r.title} — {fullName(r.manager)}
            </option>
          ))}
        </select>
      </div>
      {recruitment.error ? <p className="dx-banner">{recruitment.error}</p> : null}
      {recruitment.data && recruitment.data.request.id === selected?.id ? (
        <OfferForm key={`${selected.id}-${recruitment.data.profile?.status}-${recruitment.data.strategy?.status}-${recruitment.data.offer?.status}`} data={recruitment.data} onChanged={recruitment.reload} />
      ) : null}
    </>
  );
}

function ApplicationsTab() {
  const [offerId, setOfferId] = useState("");
  const [choices, setChoices] = useState({});
  const [reason, setReason] = useState("");
  const [documentsApplicant, setDocumentsApplicant] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const offers = useApi(() => get("/offers?status=PUBLISHED&limit=100"));
  const offerList = offers.data ?? [];
  const selected = offerList.find((o) => o.id === offerId) ?? offerList[0];
  const applications = useApi(
    () => (selected ? get(`/offers/${selected.id}/applications?limit=100&sort=receivedAt`) : Promise.resolve([])),
    [selected?.id]
  );
  const rows = useMemo(() => applications.data ?? [], [applications.data]);

  // The agent's latest suggestion for each application, best score first.
  const suggestions = useMemo(
    () =>
      rows
        .filter((a) => a.status === "RECEIVED" && a.suggestions.length)
        .map((a) => ({ application: a, suggestion: a.suggestions.at(-1) }))
        .sort((x, y) => y.suggestion.score - x.suggestion.score),
    [rows]
  );

  const choose = (id, value) => setChoices((current) => ({ ...current, [id]: current[id] === value ? "" : value }));
  const chosen = (value) => Object.keys(choices).filter((id) => choices[id] === value);

  async function confirm() {
    setBusy(true);
    setError("");
    try {
      for (const [value, decision] of [["yes", "PRESELECTED"], ["no", "REFUSED"]]) {
        const applicationIds = chosen(value);
        if (applicationIds.length) {
          await api(`/offers/${selected.id}/preselection`, {
            method: "POST",
            body: { applicationIds, decision, reason: reason.trim() },
          });
        }
      }
      setChoices({});
      setReason("");
      applications.reload();
    } catch (err) {
      setError(errorText(err));
      applications.reload();
    } finally {
      setBusy(false);
    }
  }

  if (offers.error) return <p className="dx-banner">{offers.error}</p>;
  if (!offers.loading && !offerList.length) return <p className="dx-info">No published offer yet.</p>;
  const pending = chosen("yes").length + chosen("no").length;

  return (
    <>
      <div className="dx-row">
        <select
          className="dx-select"
          aria-label="Offer"
          value={selected?.id ?? ""}
          onChange={(e) => {
            setOfferId(e.target.value);
            setChoices({});
          }}
        >
          {offerList.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title}
            </option>
          ))}
        </select>
        {pending ? (
          <>
            <input
              className="dx-select"
              style={{ minWidth: 260 }}
              placeholder="Reason for these choices"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <button type="button" className="dx-btn" disabled={busy || !reason.trim()} onClick={confirm}>
              Confirm {pending} choice{pending > 1 ? "s" : ""}
            </button>
          </>
        ) : null}
      </div>
      {error || applications.error ? <p className="dx-banner">{error || applications.error}</p> : null}
      <div className="recruiter-application-layout">
        <section className="recruiter-applicant-list" aria-label="Candidate applications">
          {!applications.loading && !rows.length ? <p className="dx-info">No application yet.</p> : null}
          {rows.map((application, index) => {
            const open = application.status === "RECEIVED";
            const decision = choices[application.id];
            return (
              <article className="recruiter-applicant-row" key={application.id}>
                <div className="recruiter-applicant-name">
                  {index === 0 ? <span>Name</span> : null}
                  <strong>{fullName(application.candidate)}</strong>
                  {!open ? <small className="dx-muted"> {APPLICATION_TEXT[application.status]}</small> : null}
                </div>
                <div className="recruiter-applicant-actions">
                  {open ? (
                    <>
                      <button
                        type="button"
                        className={`recruiter-decision recruiter-decision--no${decision === "no" ? " is-selected" : ""}`}
                        aria-pressed={decision === "no"}
                        onClick={() => choose(application.id, "no")}
                      >
                        NO
                      </button>
                      <button
                        type="button"
                        className={`recruiter-decision recruiter-decision--yes${decision === "yes" ? " is-selected" : ""}`}
                        aria-pressed={decision === "yes"}
                        onClick={() => choose(application.id, "yes")}
                      >
                        Yes
                      </button>
                    </>
                  ) : null}
                  <button type="button" className="recruiter-documents" onClick={() => setDocumentsApplicant(application)}>
                    Documents
                  </button>
                </div>
              </article>
            );
          })}
        </section>
        <aside className="recruiter-agent-panel">
          <img className="recruiter-agent-bot" src={chatbotBotIcon} alt="" aria-hidden="true" />
          <h2>Your specialized agent</h2>
          <h3>
            <span aria-hidden="true">☼</span> Suggestions
          </h3>
          {suggestions.length ? (
            suggestions.map(({ application, suggestion }) => (
              <p key={application.id}>
                <strong>{fullName(application.candidate)}</strong>{" "}
                {suggestion.verdict === "KEEP" ? "Suggested to keep" : "Suggested to refuse"} ({suggestion.score}/100).{" "}
                {suggestion.reasons}
              </p>
            ))
          ) : (
            <p>No suggestion for the applications waiting for review.</p>
          )}
        </aside>
      </div>
      {documentsApplicant ? (
        <div
          className="recruiter-documents-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={`Documents for ${fullName(documentsApplicant.candidate)}`}
          onClick={() => setDocumentsApplicant(null)}
        >
          <section onClick={(event) => event.stopPropagation()}>
            <button type="button" aria-label="Close documents" onClick={() => setDocumentsApplicant(null)}>
              ×
            </button>
            <h2>Documents</h2>
            <strong>{fullName(documentsApplicant.candidate)}</strong>
            <ul>
              {documentsApplicant.documents.map((d) => (
                <li key={d.id}>
                  <a href={documentUrl(d.id)} target="_blank" rel="noreferrer">
                    {DOCUMENT_TEXT[d.type] ?? d.type}: {d.fileName}
                  </a>
                </li>
              ))}
              {documentsApplicant.missingDocuments.map((type) => (
                <li key={type}>{DOCUMENT_TEXT[type] ?? type}: missing</li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}
    </>
  );
}

export function RecruiterPage({ user, onSignOut }) {
  const [activeTab, setActiveTab] = useState(RECRUITER_TABS[0]);

  return (
    <div className="manager-page recruiter-page" style={{ "--manager-background": `url(${managerBackground})` }}>
      <aside className="manager-sidebar recruiter-sidebar" aria-label="Recruiter navigation">
        <div className="manager-profile">
          <div className="recruiter-avatar" aria-hidden="true">
            <i />
          </div>
          <p className="manager-name">{user?.name}</p>
          <p className="manager-role">{user?.roleLabel}</p>
        </div>
        <nav className="manager-nav">
          {RECRUITER_TABS.map((tab, index) => (
            <button
              key={tab}
              type="button"
              className={activeTab === tab ? "manager-nav-item manager-nav-item--active" : "manager-nav-item"}
              onClick={() => setActiveTab(tab)}
              aria-current={activeTab === tab ? "page" : undefined}
            >
              <span className="manager-nav-icon" aria-hidden="true">
                {index === 0 ? "⌂" : "◇"}
              </span>
              <span>{tab}</span>
            </button>
          ))}
          <button type="button" className="manager-nav-item manager-logout" onClick={onSignOut}>
            <span>Log out</span>
          </button>
        </nav>
      </aside>
      <main className={`manager-main recruiter-main${activeTab === "Applications" ? " recruiter-main--applications" : ""}`}>
        <header className="manager-header">
          <div>
            <h1 className="manager-title">{activeTab === "Applications" ? "Candidates applications" : "Offers"}</h1>
            {activeTab === "Offer and channels" ? <p className="recruiter-offer-subtitle">Post your job offers</p> : null}
          </div>
          {activeTab !== "Applications" ? (
            <button type="button" className="manager-bell" aria-label="Notifications">
              <img className="manager-bell-icon" src={badgeIcon} alt="" />
            </button>
          ) : null}
        </header>
        {activeTab === "Offer and channels" ? <OfferTab /> : <ApplicationsTab />}
      </main>
    </div>
  );
}
