import { useState } from "react";
import { NewRequestForm } from "./NewRequestForm.jsx";
import managerBackground from "../assets/requests-background.svg";
import badgeIcon from "../assets/badge-icon.svg";
import chatbotLauncher from "../assets/chatbot-launcher.svg";
import newChatIcon from "../assets/new-chat-icon.svg";
import chatExpandIcon from "../assets/chat-expand.svg";
import chatShrinkIcon from "../assets/chat-shrink.svg";
import chatSidebarUiIcon from "../assets/chat-sidebar.svg";
import chatSidebarCompactIcon from "../assets/chat-sidebar-compact.svg";
import boxIcon from "../assets/u_box.svg";
import homeIcon from "../assets/u_home-alt.svg";

/**
 * Manager dashboard. Local state controls the selected sidebar page, request
 * filters and pages, request/evaluation dialogs, and the chatbot overlay.
 * The request and criterion arrays are demo data held in memory for this UI.
 */
// Static SVG icons hoisted outside the component (`rendering-hoist-jsx`).
const avatarIcon = (
  <svg width="46" height="46" viewBox="0 0 46 46" fill="none" aria-hidden="true">
    <circle cx="23" cy="23" r="22" stroke="#ea6345" strokeWidth="2.4" />
    <circle cx="23" cy="18" r="6" fill="#ea6345" />
    <path
      d="M11.5 37.5C13.8 31.8 18 29 23 29C28 29 32.2 31.8 34.5 37.5"
      fill="#ea6345"
    />
  </svg>
);

const requestsIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9.5z" />
  </svg>
);

const newRequestIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="9" cy="8" r="3.5" />
    <path d="M3 19.5c0-3 2.7-5 6-5s6 2 6 5" />
    <circle cx="17.5" cy="9.5" r="2.5" />
    <path d="M16.5 14.8c2.4.4 4.5 2 4.5 4.7" />
  </svg>
);

const paymentsIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6 10v4M18 10v4" />
  </svg>
);

const attendanceIcon = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
    <path d="M8 3v4M16 3v4M3.5 9.5h17" />
    <path d="m9.5 14.5 2 2 3.5-3.5" />
  </svg>
);

const bellIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </svg>
);

const chatIcon = (
  <svg width="56" height="46" viewBox="0 0 56 46" fill="none" aria-hidden="true">
    <path
      d="M4 10a6 6 0 0 1 6-6h26a6 6 0 0 1 6 6v16a6 6 0 0 1-6 6H17l-9 7v-7H10a6 6 0 0 1-6-6V10z"
      fill="#ffffff"
    />
    <circle cx="17" cy="18" r="2" fill="#4b5563" />
    <circle cx="23" cy="18" r="2" fill="#4b5563" />
    <circle cx="29" cy="18" r="2" fill="#4b5563" />
    <path
      d="M28 21a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v11a4 4 0 0 1-4 4h-3v5l-6-5h-7a4 4 0 0 1-4-4V21z"
      fill="#ea6345"
    />
    <circle cx="37" cy="26.5" r="1.4" fill="#ffffff" />
    <circle cx="42" cy="26.5" r="1.4" fill="#ffffff" />
    <circle cx="47" cy="26.5" r="1.4" fill="#ffffff" />
  </svg>
);

const NAV_TABS = [
  // Sidebar entries are data-driven so labels and active states stay in sync.
  {
    id: "requests",
    label: "Requests",
    heading: "Requests",
    subtitle: "Your hiring requests.",
    icon: homeIcon,
  },
  {
    id: "candidates",
    label: "Candidate",
    heading: "Candidate",
    subtitle: "Manage candidates.",
    icon: boxIcon,
  },
];

/**
 * Department Manager dashboard shown after signing in.
 */
export function ManagerPage({ user, onSignOut }) {
  // Dashboard state: request rows are session-only and disappear on refresh.
  const [activeTab, setActiveTab] = useState("requests");
  const [search, setSearch] = useState("");
  const [requests, setRequests] = useState([]);
  const [requestPage, setRequestPage] = useState(0);
  const [showNewRequest, setShowNewRequest] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatExpanded, setChatExpanded] = useState(false);
  const [chatSidebarOpen, setChatSidebarOpen] = useState(false);
  const [chatQuestion, setChatQuestion] = useState("");
  const [candidateAction, setCandidateAction] = useState(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [evaluationRequest, setEvaluationRequest] = useState(null);
  const [showCriterionForm, setShowCriterionForm] = useState(false);
  const [criterionName, setCriterionName] = useState("");
  const [criterionPoints, setCriterionPoints] = useState("1");
  const [criterionError, setCriterionError] = useState("");
  const [gridCriteria, setGridCriteria] = useState([
    { title: "Experience in customer relations", detail: "At least three years", score: 1 },
    { title: "French and english", detail: "Profesional speaking and writing", score: 1 },
    { title: "CMR tools", detail: "", score: 1 },
    { title: "Sens of negotiation", detail: "Assessed through practical scenarios", score: 1 },
    { title: "Geographic availability", detail: "1 job in oran another in tlemen", score: 1 },
  ]);

  function addGridCriterion() {
    // Read the add-criterion form while enforcing the evaluation grid's 5-point cap.
    const points = Number(criterionPoints);
    if (!criterionName.trim() || !Number.isInteger(points) || points < 1) {
      setCriterionError("Enter a criterion name and a positive whole number of points.");
      return;
    }
    const total = gridCriteria.reduce((sum, criterion) => sum + criterion.score, 0);
    if (total + points > 5) {
      setCriterionError(`The grid can total 5 points. Only ${5 - total} point(s) remain.`);
      return;
    }
    setGridCriteria((rows) => [...rows, { title: criterionName.trim(), detail: `${points} point${points === 1 ? "" : "s"}`, score: points }]);
    setCriterionName("");
    setCriterionPoints("1");
    setCriterionError("");
    setShowCriterionForm(false);
  }

  const currentTab = NAV_TABS.find((tab) => tab.id === activeTab) ?? NAV_TABS[0];
  const query = search.trim().toLowerCase();
  const sampleRequests = [
        { id: "sample-1", jobTitle: "Account Manager", posts: 3, date: "12/2/2026", status: "Approved", evaluation: "Add grid" },
        { id: "sample-2", jobTitle: "Customer Support Agent", posts: 2, date: "3/4/2026", status: "Approved", evaluation: "Add grid" },
        { id: "sample-3", jobTitle: "Data Analyst", posts: 1, date: "3/1/2026", status: "Pending", evaluation: "Not approved yet" },
        { id: "sample-4", jobTitle: "Digital Marketing Specialist", posts: 2, date: "7/6/2026", status: "Refused", evaluation: "No evaluation" },
        { id: "sample-5", jobTitle: "Sales Representative", posts: 1, date: "3/5/2026", status: "Refused", evaluation: "No evaluation" },
      ];
  const sourceRequests = [...requests, ...sampleRequests];
  const displayedRequests = sourceRequests.filter((item) =>
    (!query || `${item.jobTitle} ${item.department || ""}`.toLowerCase().includes(query)) &&
    (statusFilter === "All" || item.status?.toLowerCase().startsWith(statusFilter.toLowerCase()))
  );
  const statusCounts = ["All", "Approved", "Pending", "Refused"].map((status) => ({
    status,
    count: status === "All" ? sourceRequests.length : sourceRequests.filter((item) => item.status?.toLowerCase().startsWith(status.toLowerCase())).length,
  }));
  const pageCount = Math.max(1, Math.ceil(displayedRequests.length / 5));
  const visibleRequests = displayedRequests.slice(requestPage * 5, requestPage * 5 + 5);
  const totalGridPoints = gridCriteria.reduce((sum, criterion) => sum + criterion.score, 0);

  function handleAddRequest(newRequest) {
    // Put new requests ahead of the retained sample rows and stamp submission date.
    setRequests((prev) => [{ ...newRequest, createdAt: Date.now() }, ...prev]);
  }

  return (
    <div className="manager-page" style={{ "--manager-background": `url(${managerBackground})` }}>
      {/* Profile and tab buttons stay in the left navigation rail. */}
      <aside className="manager-sidebar" aria-label="Manager navigation">
        <div className="manager-profile">
          <div className="manager-avatar">{avatarIcon}</div>
          <p className="manager-name">{user?.name || "Nassim B."}</p>
          <p className="manager-role">{user?.role || "Department Manager"}</p>
        </div>

        <nav className="manager-nav">
          {NAV_TABS.map(({ id, label, icon }) => {
            const isActive = id === activeTab;
            return (
              <button
                key={id}
                type="button"
                className={isActive ? "manager-nav-item manager-nav-item--active" : "manager-nav-item"}
                onClick={() => setActiveTab(id)}
                aria-current={isActive ? "page" : undefined}
              >
                <span className="manager-nav-icon" aria-hidden="true"><img src={icon} alt="" /></span>
                <span>{label}</span>
              </button>
            );
          })}
          <button type="button" className="manager-nav-item manager-logout" onClick={onSignOut}>
            <span>Log out</span>
          </button>
        </nav>

      </aside>

      {/* Main header and the currently selected section. */}
      <main className="manager-main">
        <header className="manager-header">
          <div>
            <h1 className="manager-title">{currentTab.heading}</h1>
            <p className="manager-subtitle">{currentTab.subtitle}</p>
          </div>

          <button
            type="button"
            className="manager-bell"
            aria-label="Notifications"
          >
            <img className="manager-bell-icon" src={badgeIcon} alt="" aria-hidden="true" />
          </button>
        </header>

        <section
          className={activeTab === "candidates" ? "manager-card manager-card--candidates" : "manager-card"}
          aria-label={currentTab.heading}
        >
          {activeTab === "candidates" ? (
            <div className="candidate-list" aria-label="Candidates">
              {[
                { name: "Boulkaboul ines", score: "4.5/5" },
                { name: "Benhemiche Zakaria", score: "5/5" },
                { name: "Amara khaled walid", score: "4/5" },
                { name: "Dechicha Abdelahh", score: "4.5/5" },
                { name: "Dechicha Abdelahh", score: "5/5" },
              ].map((candidate, index) => (
                <article className="candidate-list-row" key={`${candidate.name}-${index}`}>
                  <div className="candidate-list-name">
                    {index === 0 ? <span className="candidate-list-label">Name</span> : null}
                    <strong>{candidate.name}</strong>
                  </div>
                  <div className="candidate-list-evaluation">
                    <span className="candidate-list-label">Assessor Evaluation</span>
                    <strong>{candidate.score}</strong>
                  </div>
                  <button type="button" className="candidate-list-action" onClick={() => setCandidateAction({ ...candidate, type: "Note" })}>Note</button>
                  <button type="button" className="candidate-list-action candidate-list-action--report" onClick={() => setCandidateAction({ ...candidate, type: "Report", reportScores: ["Experience in customer relations", "French and english", "CMR tools", "Sens of negotiation", "Geographic availability"].map((label) => [label, Math.floor(Math.random() * 11) / 2]) })}>Report</button>
                </article>
              ))}
            </div>
          ) : (
            <>
              <div className="manager-toolbar manager-request-toolbar">
                <input
                  type="search"
                  className="manager-search"
                  placeholder="Search"
                  aria-label="Search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <div className="manager-request-filters" role="group" aria-label="Filter requests by status">
                  {statusCounts.map(({ status, count }) => (
                    <button key={status} type="button" className={statusFilter === status ? "manager-request-filter manager-request-filter--active" : "manager-request-filter"} onClick={() => { setStatusFilter(status); setRequestPage(0); }}>{status}<b>{count}</b></button>
                  ))}
                </div>
                <button type="button" className="manager-add-request" onClick={() => setShowNewRequest(true)}>Add new request</button>
              </div>

              {activeTab === "requests" ? (
                <div className="manager-request-table">
                  <div className="manager-request-row manager-request-row--head"><span>Position</span><span>Seats</span><span>Date</span><span>Status</span><span>Evaluation grid</span></div>
                  {visibleRequests.map((item) => (
                    <div key={item.id} className="manager-request-row">
                      <strong>{item.jobTitle}</strong><span>{item.posts}</span><span>{item.date || (item.createdAt ? new Date(item.createdAt).toLocaleDateString() : "—")}</span>
                      <span><i className={`manager-request-status manager-request-status--${(item.status || "pending").toLowerCase().split(" ")[0]}`}>{item.status}</i></span>
                      <span className="manager-request-evaluation">{item.evaluation === "Add grid" ? <button type="button" className="manager-request-grid-button" onClick={() => setEvaluationRequest(item)}>Add grid</button> : item.evaluation || (item.status?.startsWith("Pending") ? "Not approved yet" : "No evaluation")}</span>
                    </div>
                  ))}
                  <div className="manager-request-bottom">
                    <div className="manager-request-pagination">
                      <button type="button" aria-label="Previous page" disabled={requestPage === 0} onClick={() => setRequestPage((page) => Math.max(0, page - 1))}>⟵</button>
                      <button type="button" aria-label="Next page" disabled={requestPage >= pageCount - 1} onClick={() => setRequestPage((page) => Math.min(pageCount - 1, page + 1))}>⟶</button>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </section>
      </main>

      {/* The form is a modal so the Requests dashboard remains behind it. */}
      {showNewRequest ? (
        <div className="request-form-overlay" role="dialog" aria-modal="true" aria-label="New hiring request">
          <section className="manager-card manager-card--form">
            <NewRequestForm onSubmitRequest={handleAddRequest} onCancel={() => setShowNewRequest(false)} />
          </section>
        </div>
      ) : null}

      {/* The selected request is passed to the editable evaluation-grid modal. */}
      {evaluationRequest ? (
        <div className="evaluation-overlay" role="dialog" aria-modal="true" aria-label={`Evaluation grid for ${evaluationRequest.jobTitle}`}>
          <section className="evaluation-modal">
            <header className="evaluation-header"><h2>Evaluation grid</h2><span>Criterias</span><button type="button" onClick={() => setEvaluationRequest(null)} aria-label="Close evaluation grid">×</button></header>
            <div className="evaluation-criteria">
              {gridCriteria.map((criterion, index) => (
                <div className="evaluation-row" key={criterion.title}>
                  <div className="evaluation-label"><strong>{criterion.title}</strong>{criterion.detail ? <small>{criterion.detail}</small> : null}</div>
                  <span className="evaluation-importance">Important</span>
                  <div className="evaluation-score"><button type="button" aria-label={`Decrease ${criterion.title} score`} onClick={() => setGridCriteria((rows) => rows.map((row, i) => i === index ? { ...row, score: Math.max(0, row.score - 1) } : row))}>−</button><b>{criterion.score}</b><button type="button" aria-label={`Increase ${criterion.title} score`} disabled={totalGridPoints >= 5} onClick={() => setGridCriteria((rows) => rows.map((row, i) => i === index ? { ...row, score: row.score + 1 } : row))}>+</button></div>
                  <button type="button" className="evaluation-delete" aria-label={`Delete ${criterion.title}`} onClick={() => setGridCriteria((rows) => rows.filter((_, i) => i !== index))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 3v6m4-6v6" /></svg></button>
                </div>
              ))}
            </div>
            {showCriterionForm ? (
              <form className="evaluation-add-form" onSubmit={(event) => { event.preventDefault(); addGridCriterion(); }}>
                <p className="evaluation-points-total">Total: {totalGridPoints}/5 points</p>
                <label>Criteria name<input required value={criterionName} onChange={(event) => setCriterionName(event.target.value)} /></label>
                <label>Number of points<input required type="number" min="1" step="1" value={criterionPoints} onChange={(event) => setCriterionPoints(event.target.value)} /></label>
                <button type="submit" className="evaluation-add-criteria">Add criteria</button>
                {criterionError ? <p className="evaluation-form-error" role="alert">{criterionError}</p> : null}
              </form>
            ) : <button type="button" className="evaluation-add-criteria" onClick={() => setShowCriterionForm(true)}>Add a criteria</button>}
          </section>
        </div>
      ) : null}

      {candidateAction ? (
        <div className="candidate-action-overlay" role="dialog" aria-modal="true" aria-label={`${candidateAction.type} for ${candidateAction.name}`} onClick={() => setCandidateAction(null)}>
          {candidateAction.type === "Report" ? (
            <section className="candidate-report-dialog" onClick={(event) => event.stopPropagation()}>
              <button type="button" aria-label="Close report" onClick={() => setCandidateAction(null)}>×</button>
              {candidateAction.reportScores.map(([label, score]) => (
                <div className="candidate-report-row" key={label}>
                  <strong>{label}</strong>
                  <div className="candidate-report-meter" role="img" aria-label={`${score} out of 5`}><span style={{ width: `${score / 5 * 100}%` }} /></div>
                  <b>{score}/5</b>
                </div>
              ))}
            </section>
          ) : (
            <section className="candidate-action-dialog" onClick={(event) => event.stopPropagation()}>
              <button type="button" aria-label="Close" onClick={() => setCandidateAction(null)}>×</button>
              <h2>Note</h2>
              <strong>{candidateAction.name}</strong>
              <textarea aria-label={`Note for ${candidateAction.name}`} placeholder="Write a note about this candidate" />
            </section>
          )}
        </div>
      ) : null}

      {/* Floating launcher and its independently toggled chatbot page. */}
      <button type="button" className="manager-chat-fab" aria-label="Open chatbot" onClick={() => setChatOpen(true)}>
        <img src={chatbotLauncher} alt="" aria-hidden="true" />
      </button>
      {chatOpen ? (
        <div className={chatExpanded ? "manager-chat-overlay" : "manager-chat-overlay manager-chat-overlay--compact"} role="dialog" aria-modal="true" aria-label="Ask our AI">
          <section className={`${chatSidebarOpen ? "manager-chat-home manager-chat-home--sidebar-open" : "manager-chat-home"}${chatExpanded ? "" : " manager-chat-home--compact"}`}>
            {chatSidebarOpen ? <aside className="manager-chat-home-sidebar"><button type="button" onClick={() => setChatQuestion("")}><img src={newChatIcon} alt="" aria-hidden="true" /><span>New chat</span></button><div>History</div></aside> : null}
            <div className="manager-chat-controls">
              <button type="button" className="manager-chat-sidebar-toggle" aria-label={chatExpanded ? "Toggle chat sidebar" : "New chat"} aria-expanded={chatExpanded ? chatSidebarOpen : undefined} onClick={() => { if (chatExpanded) setChatSidebarOpen((open) => !open); else { setChatQuestion(""); setChatSidebarOpen(false); } }}><img src={chatExpanded ? chatSidebarUiIcon : chatSidebarCompactIcon} alt="" aria-hidden="true" /></button>
            </div>
            <button type="button" className="manager-chat-expand" onClick={() => setChatExpanded((expanded) => !expanded)} aria-label={chatExpanded ? "Shrink chatbot" : "Expand chatbot"}><img src={chatExpanded ? chatShrinkIcon : chatExpandIcon} alt="" aria-hidden="true" /></button>
            <button type="button" className="manager-chat-home-close" onClick={() => { setChatOpen(false); setChatExpanded(false); setChatSidebarOpen(false); }} aria-label="Close chatbot">×</button>
            <svg className="manager-chat-home-bot" viewBox="0 0 88 82" aria-hidden="true"><path d="M44 4v9m-4-9a4 4 0 1 0 8 0 4 4 0 0 0-8 0ZM31 17c0-5 5-8 13-8s13 3 13 8v5c13 4 22 16 22 30v6c0 11-10 19-22 19H31C19 77 9 69 9 58v-6c0-14 9-26 22-30v-5Z" fill="none" stroke="white" strokeWidth="6" strokeLinejoin="round"/><ellipse cx="31" cy="48" rx="5" ry="8" fill="white"/><ellipse cx="57" cy="48" rx="5" ry="8" fill="white"/></svg>
            <h2>Ask our AI anything</h2>
            <div className="manager-chat-home-compose">
              <p>Suggestions on what to ask Our AI</p>
              <div className="manager-chat-suggestions">
                <button type="button" onClick={() => setChatQuestion("What can I ask you to do?")}>What can I ask you to do?</button>
                <button type="button" onClick={() => setChatQuestion("Which one of my projects is performing the best?")}>Which one of my projects is performing the best?</button>
                <button type="button" onClick={() => setChatQuestion("What projects should I be concerned about right now?")}>What projects should I be concerned about right now?</button>
              </div>
              <form onSubmit={(event) => event.preventDefault()}>
                <input aria-label="Ask a question" placeholder="Ask me anything about your projects" value={chatQuestion} onChange={(event) => setChatQuestion(event.target.value)} />
                <button type="submit" aria-label="Send question"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 4 35 20 5 36l5-14 15-2-15-2L5 4Z" /></svg></button>
              </form>
            </div>
          </section>
        </div>
      ) : null}

    </div>
  );
}
