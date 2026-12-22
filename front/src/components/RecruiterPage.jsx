import { useState } from "react";
import managerBackground from "../assets/requests-background.svg";
import badgeIcon from "../assets/badge-icon.svg";
import chatbotBotIcon from "../assets/chatbot-bot.svg";

/** Recruiter dashboard with an offer form and applicant review page. */
const RECRUITER_TABS = ["Offer and channels", "Applications"];
const INITIAL_APPLICANTS = [
  { name: "Boulkaboul ines", decision: "" },
  { name: "Benhemiche Zakaria", decision: "" },
  { name: "Amara khaled walid", decision: "" },
  { name: "Dechicha Abdelahh", decision: "" },
  { name: "Dechicha Abdelahh", decision: "" },
];

export function RecruiterPage({ user, onSignOut }) {
  // Keep the selected section highlighted and show the signed-in recruiter's name.
  const [activeTab, setActiveTab] = useState(RECRUITER_TABS[0]);
  const [offer, setOffer] = useState({ title: "", location: "", skills: "", positions: "", documents: "" });
  const [channels, setChannels] = useState([true, true, true, false]);
  const [submitted, setSubmitted] = useState(false);
  const [applicants, setApplicants] = useState(INITIAL_APPLICANTS);
  const [documentsApplicant, setDocumentsApplicant] = useState(null);
  const displayName = user?.name || "Recruiter";

  function updateOffer(field, value) {
    setOffer((current) => ({ ...current, [field]: value }));
    setSubmitted(false);
  }

  return (
    <div className="manager-page recruiter-page" style={{ "--manager-background": `url(${managerBackground})` }}>
      {/* Recruiter navigation uses the same visual shell as the manager page. */}
      <aside className="manager-sidebar recruiter-sidebar" aria-label="Recruiter navigation">
        <div className="manager-profile">
          <div className="recruiter-avatar" aria-hidden="true"><i /></div>
          <p className="manager-name">{displayName}</p>
          <p className="manager-role">Recruiter</p>
        </div>
        <nav className="manager-nav">
          {RECRUITER_TABS.map((tab, index) => (
            <button key={tab} type="button" className={activeTab === tab ? "manager-nav-item manager-nav-item--active" : "manager-nav-item"} onClick={() => setActiveTab(tab)} aria-current={activeTab === tab ? "page" : undefined}>
              <span className="manager-nav-icon" aria-hidden="true">{index === 0 ? "⌂" : "◇"}</span>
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
          <div><h1 className="manager-title">{activeTab === "Applications" ? "Candidates applications" : "Offers"}</h1>{activeTab === "Offer and channels" ? <p className="recruiter-offer-subtitle">Post your job offers</p> : null}</div>
          {activeTab !== "Applications" ? <button type="button" className="manager-bell" aria-label="Notifications"><img className="manager-bell-icon" src={badgeIcon} alt="" /></button> : null}
        </header>
        {activeTab === "Offer and channels" ? <form className="recruiter-offer-form" onSubmit={(event) => { event.preventDefault(); setSubmitted(true); }}>
          <label className="recruiter-offer-field">Job Title<input required value={offer.title} onChange={(event) => updateOffer("title", event.target.value)} /></label>
          <label className="recruiter-offer-field">Location<input required value={offer.location} onChange={(event) => updateOffer("location", event.target.value)} /></label>
          <label className="recruiter-offer-field">Essential skills<input required value={offer.skills} onChange={(event) => updateOffer("skills", event.target.value)} /></label>
          <label className="recruiter-offer-field">Positions<input required type="number" min="1" step="1" value={offer.positions} onChange={(event) => updateOffer("positions", event.target.value)} /></label>
          <fieldset className="recruiter-channel-field"><legend>Search channels</legend>{["Internal posting", "Job boards", "Professional networks", "Recruitment firm"].map((channel, index) => <label key={channel}><input type="checkbox" checked={channels[index]} onChange={(event) => setChannels((current) => current.map((value, i) => i === index ? event.target.checked : value))} /><span>{channel}</span></label>)}</fieldset>
          <label className="recruiter-offer-field">Required documents<input value={offer.documents} onChange={(event) => updateOffer("documents", event.target.value)} /></label>
          <button className="recruiter-submit-offer" type="submit">{submitted ? "Sent to HR for approval" : "Send to HR for approval"}</button>
        </form> : (
          <div className="recruiter-application-layout">
            <section className="recruiter-applicant-list" aria-label="Candidate applications">
              {applicants.map((applicant, index) => (
                <article className="recruiter-applicant-row" key={`${applicant.name}-${index}`}>
                  <div className="recruiter-applicant-name">{index === 0 ? <span>Name</span> : null}<strong>{applicant.name}</strong></div>
                  <div className="recruiter-applicant-actions">
                    <button type="button" className={`recruiter-decision recruiter-decision--no${applicant.decision === "no" ? " is-selected" : ""}`} aria-pressed={applicant.decision === "no"} onClick={() => setApplicants((rows) => rows.map((row, i) => i === index ? { ...row, decision: row.decision === "no" ? "" : "no" } : row))}>NO</button>
                    <button type="button" className={`recruiter-decision recruiter-decision--yes${applicant.decision === "yes" ? " is-selected" : ""}`} aria-pressed={applicant.decision === "yes"} onClick={() => setApplicants((rows) => rows.map((row, i) => i === index ? { ...row, decision: row.decision === "yes" ? "" : "yes" } : row))}>Yes</button>
                    <button type="button" className="recruiter-documents" onClick={() => setDocumentsApplicant(applicant)}>Documents</button>
                  </div>
                </article>
              ))}
            </section>
            <aside className="recruiter-agent-panel">
              <img className="recruiter-agent-bot" src={chatbotBotIcon} alt="" aria-hidden="true" />
              <h2>Your specialized agent</h2>
              <h3><span aria-hidden="true">☼</span> Suggestions</h3>
              <p><strong>Boulkaboul ines</strong> Suggested for first review. Examine her profile for relevant qualifications, experience and skills matching the job requirements.</p>
              <p><strong>Benhemiche Zakaria</strong> Suggested for second review. Pay particular attention to his professional experience and technical competencies</p>
            </aside>
          </div>
        )}
      </main>
      {documentsApplicant ? <div className="recruiter-documents-overlay" role="dialog" aria-modal="true" aria-label={`Documents for ${documentsApplicant.name}`} onClick={() => setDocumentsApplicant(null)}><section onClick={(event) => event.stopPropagation()}><button type="button" aria-label="Close documents" onClick={() => setDocumentsApplicant(null)}>×</button><h2>Documents</h2><strong>{documentsApplicant.name}</strong><ul><li>Resume</li><li>Cover letter</li><li>Diplomas and certificates</li></ul></section></div> : null}
    </div>
  );
}
