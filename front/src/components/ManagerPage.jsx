import { useState } from "react";
import { api, errorText, formatDate, fullName, get, useApi } from "../api.js";
import { DecisionDialog, ReportDialog } from "./DecisionDialog.jsx";
import { STATUS_TEXT, loadFinalists, scoreText } from "./finalists.js";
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
 * Requests, grids and candidates come from the API.
 */

// How each API status is shown, and which filter it belongs to.
const REQUEST_STATUS = {
  DRAFT: { label: "Draft", group: "Pending" },
  SUBMITTED: { label: "Pending", group: "Pending" },
  RETURNED: { label: "Pending details", group: "Pending" },
  APPROVED: { label: "Approved", group: "Approved" },
  REFUSED: { label: "Refused", group: "Refused" },
};
const LEVEL_TEXT = { ESSENTIAL: "Essential", TRAINABLE: "Trainable" };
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
  const requestList = useApi(() => get("/requests?limit=100"));
  const requests = requestList.data ?? [];
  const reloadRequests = requestList.reload;
  // Loaded each time the Candidate tab opens.
  const finalistList = useApi(() => (activeTab === "candidates" ? loadFinalists() : Promise.resolve([])), [activeTab]);
  const finalists = finalistList.data ?? [];
  const reloadFinalists = finalistList.reload;
  const pageError = requestList.error || finalistList.error;
  const [editedRequest, setEditedRequest] = useState(null);
  const [requestPage, setRequestPage] = useState(0);
  const [showNewRequest, setShowNewRequest] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatExpanded, setChatExpanded] = useState(false);
  const [chatSidebarOpen, setChatSidebarOpen] = useState(false);
  const [chatQuestion, setChatQuestion] = useState("");
  const [decisionFor, setDecisionFor] = useState(null);
  const [reportFor, setReportFor] = useState(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [evaluationRequest, setEvaluationRequest] = useState(null);
  const [showCriterionForm, setShowCriterionForm] = useState(false);
  const [criterionName, setCriterionName] = useState("");
  const [criterionPoints, setCriterionPoints] = useState("3");
  const [criterionLevel, setCriterionLevel] = useState("ESSENTIAL");
  const [criterionError, setCriterionError] = useState("");
  // Criteria of the open grid: { name, level, weight 1 to 5 }. Locked once interviews are planned.
  const [gridCriteria, setGridCriteria] = useState([]);
  const [gridLocked, setGridLocked] = useState(false);
  const [gridMessage, setGridMessage] = useState("");
  const [gridSaving, setGridSaving] = useState(false);

  async function openGrid(request) {
    setEvaluationRequest(request);
    setGridCriteria([]);
    setGridLocked(false);
    setGridMessage("Loading…");
    setShowCriterionForm(false);
    try {
      const { grid, proposedCriteria } = await get(`/requests/${request.id}/grid`);
      const criteria = grid ? grid.criteria : proposedCriteria;
      setGridCriteria(criteria.map(({ name, level, weight }) => ({ name, level, weight })));
      setGridLocked(Boolean(grid?.lockedAt));
      setGridMessage(
        grid?.lockedAt
          ? "Interviews are planned: the grid can no longer change."
          : grid
            ? ""
            : "Proposed from the approved profile. Adjust it, then save."
      );
    } catch (err) {
      setGridMessage(errorText(err));
    }
  }

  async function saveGrid() {
    setGridSaving(true);
    try {
      await api(`/requests/${evaluationRequest.id}/grid`, { method: "PUT", body: { criteria: gridCriteria } });
      setGridMessage("Grid saved.");
    } catch (err) {
      setGridMessage(errorText(err));
    } finally {
      setGridSaving(false);
    }
  }

  function addGridCriterion() {
    const weight = Number(criterionPoints);
    const name = criterionName.trim();
    if (!name || !Number.isInteger(weight) || weight < 1 || weight > 5) {
      setCriterionError("Enter a criterion name and a weight from 1 to 5.");
      return;
    }
    if (gridCriteria.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      setCriterionError("This criterion is already in the grid.");
      return;
    }
    setGridCriteria((rows) => [...rows, { name, level: criterionLevel, weight }]);
    setCriterionName("");
    setCriterionPoints("3");
    setCriterionError("");
    setShowCriterionForm(false);
  }

  async function editRequest(request) {
    let returnReason = "";
    if (request.status === "RETURNED") {
      try {
        const history = await get(`/requests/${request.id}/history`);
        returnReason = history.filter((e) => e.status === "RETURNED" && e.reason).at(-1)?.reason ?? "";
      } catch {
        // The form still opens without the DRH's question.
      }
    }
    setEditedRequest({ request, returnReason });
    setShowNewRequest(true);
  }

  const currentTab = NAV_TABS.find((tab) => tab.id === activeTab) ?? NAV_TABS[0];
  const query = search.trim().toLowerCase();
  const groupOf = (item) => REQUEST_STATUS[item.status]?.group ?? "Pending";
  const displayedRequests = requests.filter(
    (item) => (!query || item.title.toLowerCase().includes(query)) && (statusFilter === "All" || groupOf(item) === statusFilter)
  );
  const statusCounts = ["All", "Approved", "Pending", "Refused"].map((status) => ({
    status,
    count: status === "All" ? requests.length : requests.filter((item) => groupOf(item) === status).length,
  }));
  const pageCount = Math.max(1, Math.ceil(displayedRequests.length / 5));
  const visibleRequests = displayedRequests.slice(requestPage * 5, requestPage * 5 + 5);

  function closeRequestForm() {
    setShowNewRequest(false);
    setEditedRequest(null);
    reloadRequests();
  }

  function evaluationCell(item) {
    if (item.status === "APPROVED") {
      if (item.closedAt) return "Closed";
      return (
        <button type="button" className="manager-request-grid-button" onClick={() => openGrid(item)}>
          Grid
        </button>
      );
    }
    if (item.status === "DRAFT" || item.status === "RETURNED") {
      return (
        <button type="button" className="manager-request-grid-button" onClick={() => editRequest(item)}>
          Edit and send
        </button>
      );
    }
    return item.status === "SUBMITTED" ? "Not approved yet" : "No evaluation";
  }

  return (
    <div className="manager-page" style={{ "--manager-background": `url(${managerBackground})` }}>
      {/* Profile and tab buttons stay in the left navigation rail. */}
      <aside className="manager-sidebar" aria-label="Manager navigation">
        <div className="manager-profile">
          <div className="manager-avatar">{avatarIcon}</div>
          <p className="manager-name">{user?.name}</p>
          <p className="manager-role">{user?.roleLabel}</p>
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

        {pageError ? <p className="dx-banner" role="alert">{pageError}</p> : null}
        <section
          className={activeTab === "candidates" ? "manager-card manager-card--candidates" : "manager-card"}
          aria-label={currentTab.heading}
        >
          {activeTab === "candidates" ? (
            <div className="candidate-list" aria-label="Candidates">
              {!finalists.length ? <p className="dx-info">No candidate results yet.</p> : null}
              {finalists.map((finalist, index) => (
                <article className="candidate-list-row" key={finalist.applicationId}>
                  <div className="candidate-list-name">
                    {index === 0 ? <span className="candidate-list-label">Name</span> : null}
                    <strong>{fullName(finalist.candidate)}</strong>
                    <small className="dx-muted">
                      {finalist.request.title} · {STATUS_TEXT[finalist.status]}
                      {finalist.hiredLocation ? ` (${finalist.hiredLocation.city})` : ""}
                    </small>
                  </div>
                  <div className="candidate-list-evaluation">
                    <span className="candidate-list-label">Assessor Evaluation</span>
                    <strong>{scoreText(finalist.average)}</strong>
                  </div>
                  <button type="button" className="candidate-list-action" onClick={() => setDecisionFor(finalist)}>Opinion</button>
                  <button type="button" className="candidate-list-action candidate-list-action--report" onClick={() => setReportFor(finalist)}>Report</button>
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
                <button type="button" className="manager-add-request" onClick={() => { setEditedRequest(null); setShowNewRequest(true); }}>Add new request</button>
              </div>

              {activeTab === "requests" ? (
                <div className="manager-request-table">
                  <div className="manager-request-row manager-request-row--head"><span>Position</span><span>Seats</span><span>Date</span><span>Status</span><span>Evaluation grid</span></div>
                  {visibleRequests.map((item) => (
                    <div key={item.id} className="manager-request-row">
                      <strong>{item.title}</strong><span>{item.positions}</span><span>{formatDate(item.submittedAt ?? item.createdAt)}</span>
                      <span><i className={`manager-request-status manager-request-status--${groupOf(item).toLowerCase()}`}>{REQUEST_STATUS[item.status]?.label ?? item.status}</i></span>
                      <span className="manager-request-evaluation">{evaluationCell(item)}</span>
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
            <NewRequestForm
              user={user}
              request={editedRequest?.request}
              returnReason={editedRequest?.returnReason}
              onSubmitRequest={closeRequestForm}
              onCancel={closeRequestForm}
            />
          </section>
        </div>
      ) : null}

      {/* The selected request is passed to the editable evaluation-grid modal. */}
      {evaluationRequest ? (
        <div className="evaluation-overlay" role="dialog" aria-modal="true" aria-label={`Evaluation grid for ${evaluationRequest.title}`}>
          <section className="evaluation-modal">
            <header className="evaluation-header"><h2>Evaluation grid</h2><span>{evaluationRequest.title}</span><button type="button" onClick={() => setEvaluationRequest(null)} aria-label="Close evaluation grid">×</button></header>
            <div className="evaluation-criteria">
              {gridCriteria.map((criterion, index) => (
                <div className="evaluation-row" key={criterion.name}>
                  <div className="evaluation-label"><strong>{criterion.name}</strong><small>Weight {criterion.weight}/5</small></div>
                  <button type="button" className="evaluation-importance" disabled={gridLocked} title="Click to switch between essential and trainable" onClick={() => setGridCriteria((rows) => rows.map((row, i) => i === index ? { ...row, level: row.level === "ESSENTIAL" ? "TRAINABLE" : "ESSENTIAL" } : row))}>{LEVEL_TEXT[criterion.level]}</button>
                  <div className="evaluation-score"><button type="button" aria-label={`Decrease ${criterion.name} weight`} disabled={gridLocked || criterion.weight <= 1} onClick={() => setGridCriteria((rows) => rows.map((row, i) => i === index ? { ...row, weight: row.weight - 1 } : row))}>−</button><b>{criterion.weight}</b><button type="button" aria-label={`Increase ${criterion.name} weight`} disabled={gridLocked || criterion.weight >= 5} onClick={() => setGridCriteria((rows) => rows.map((row, i) => i === index ? { ...row, weight: row.weight + 1 } : row))}>+</button></div>
                  <button type="button" className="evaluation-delete" disabled={gridLocked} aria-label={`Delete ${criterion.name}`} onClick={() => setGridCriteria((rows) => rows.filter((_, i) => i !== index))}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 3v6m4-6v6" /></svg></button>
                </div>
              ))}
            </div>
            {gridMessage ? <p className="dx-info" role="status">{gridMessage}</p> : null}
            {gridLocked ? null : showCriterionForm ? (
              <form className="evaluation-add-form" onSubmit={(event) => { event.preventDefault(); addGridCriterion(); }}>
                <label>Criteria name<input required value={criterionName} onChange={(event) => setCriterionName(event.target.value)} /></label>
                <label>Weight (1 to 5)<input required type="number" min="1" max="5" step="1" value={criterionPoints} onChange={(event) => setCriterionPoints(event.target.value)} /></label>
                <label>Level<select className="dx-select" value={criterionLevel} onChange={(event) => setCriterionLevel(event.target.value)}><option value="ESSENTIAL">Essential</option><option value="TRAINABLE">Trainable</option></select></label>
                <button type="submit" className="evaluation-add-criteria">Add criteria</button>
                {criterionError ? <p className="evaluation-form-error" role="alert">{criterionError}</p> : null}
              </form>
            ) : (
              <div className="dx-row">
                <button type="button" className="evaluation-add-criteria" onClick={() => setShowCriterionForm(true)}>Add a criteria</button>
                <button type="button" className="evaluation-add-criteria" disabled={gridSaving || !gridCriteria.length} onClick={saveGrid}>{gridSaving ? "Saving…" : "Save grid"}</button>
              </div>
            )}
          </section>
        </div>
      ) : null}

      {decisionFor ? (
        <DecisionDialog user={user} finalist={decisionFor} onClose={() => setDecisionFor(null)} onChanged={reloadFinalists} />
      ) : null}
      {reportFor ? <ReportDialog finalist={reportFor} onClose={() => setReportFor(null)} /> : null}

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
