import { useMemo, useState } from "react";
import { api, errorText, formatDate, fullName, get, useApi } from "../api.js";
import { CandidatesView } from "../components/hr/CandidatesView.jsx";
import { HRSidebar } from "../components/hr/HRSidebar.jsx";
import { JobSearchView } from "../components/hr/JobSearchView.jsx";
import { PendingApprovals } from "../components/hr/PendingApprovals.jsx";
import { RequestDetailsModal } from "../components/hr/RequestDetailsModal.jsx";
import { RequestsTable } from "../components/hr/RequestsTable.jsx";
import chatbotIcon from "../assets/chatbot-icon.png";
import "../styles/hr-dashboard.css";

// Statuses of the API, as the table shows them. "Detailed" rows wait for the DRH's decision.
const TABLE_STATUS = { SUBMITTED: "Detailed", RETURNED: "Pending", APPROVED: "Approved", REFUSED: "Refused" };

function requestDetails(request) {
  const essential = request.skills.filter((s) => s.level === "ESSENTIAL").map((s) => s.name);
  const trainable = request.skills.filter((s) => s.level === "TRAINABLE").map((s) => s.name);
  return (
    <>
      {request.justification}
      <br />
      <b>Missions:</b> {request.missions.join(" · ") || "—"}
      <br />
      <b>Cities:</b> {request.locations.map((l) => `${l.city} (${l.positions})`).join(", ") || "—"}
      {" · "}
      <b>Experience:</b> {request.minExperienceYears ?? "—"} year(s)
      {" · "}
      <b>Start:</b> {formatDate(request.desiredStartDate)}
      <br />
      <b>Essential skills:</b> {essential.join(", ") || "—"}
      {trainable.length ? (
        <>
          {" · "}
          <b>Trainable:</b> {trainable.join(", ")}
        </>
      ) : null}
    </>
  );
}

const toRow = (request) => ({
  id: request.id,
  position: request.title,
  seats: request.positions,
  date: formatDate(request.submittedAt ?? request.createdAt),
  status: TABLE_STATUS[request.status] ?? "Pending",
  managerName: fullName(request.manager),
  department: request.manager.department ?? "",
  notes: requestDetails(request),
});

const REASON_DIALOGS = {
  return: { title: "Ask for details", submitLabel: "Send request", placeholder: "Write your question for the manager..." },
  refuse: { title: "Deny the request", submitLabel: "Deny", placeholder: "Why is the request denied?" },
  "profile/return": { title: "Return the job profile", submitLabel: "Return", placeholder: "What should the recruiter change?" },
  "strategy/return": { title: "Return the search channels", submitLabel: "Return", placeholder: "What should the recruiter change?" },
};

export default function HRDashboard({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState("requests");
  const [activeFilter, setActiveFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [reasonDialog, setReasonDialog] = useState(null);
  const [actionError, setActionError] = useState("");
  // Bumped after each decision on a profile or channels, to reload the approvals.
  const [approvalsVersion, setApprovalsVersion] = useState(0);
  // Drafts are never sent to the DRH: the API does not list them for her.
  const list = useApi(() => get("/requests?limit=100&sort=-submittedAt"));
  const requests = useMemo(() => (list.data ?? []).map(toRow), [list.data]);
  const reload = list.reload;
  const error = actionError || list.error;
  const setError = setActionError;

  const counts = useMemo(() => {
    const result = { All: requests.length, Approved: 0, Pending: 0, Refused: 0, Detailed: 0 };
    for (const req of requests) {
      if (result[req.status] !== undefined) result[req.status] += 1;
    }
    return result;
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((req) => {
      const matchesStatus = activeFilter === "All" || req.status === activeFilter;
      const matchesQuery =
        !q || req.position.toLowerCase().includes(q) || req.managerName.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [requests, activeFilter, searchQuery]);

  async function updateStatus(id, nextStatus) {
    const request = requests.find((r) => r.id === id);
    if (nextStatus === "Pending") return setReasonDialog({ request, action: "return" });
    if (nextStatus === "Refused") return setReasonDialog({ request, action: "refuse" });
    try {
      setError("");
      await api(`/requests/${id}/approve`, { method: "POST" });
      reload();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function approveStep(item) {
    try {
      setError("");
      await api(`/requests/${item.row.id}/${item.kind}/approve`, { method: "POST" });
    } catch (err) {
      setError(errorText(err));
    }
    setApprovalsVersion((v) => v + 1);
  }

  async function sendReason(id, reason) {
    const { action } = reasonDialog;
    setReasonDialog(null);
    try {
      setError("");
      await api(`/requests/${id}/${action}`, { method: "POST", body: { reason } });
      reload();
      setApprovalsVersion((v) => v + 1);
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div className="hr-shell">
      <div className="hr-layout">
        <HRSidebar user={user} activeTab={activeTab} onSelectTab={setActiveTab} onLogout={onLogout} />

        <main className="hr-main">
          {error ? (
            <p className="dx-banner" role="alert">
              {error}
            </p>
          ) : null}
          {activeTab === "requests" ? (
            <>
              <header className="hr-header">
                <h1 className="hr-title">Requests</h1>
                <p className="hr-subtitle">Your received requests.</p>
              </header>

              <PendingApprovals
                version={approvalsVersion}
                onApprove={approveStep}
                onReturn={(item) => setReasonDialog({ request: item.row, action: `${item.kind}/return` })}
              />

              <RequestsTable
                requests={filteredRequests}
                counts={counts}
                activeFilter={activeFilter}
                searchQuery={searchQuery}
                selectedId={selectedId}
                onFilterChange={setActiveFilter}
                onSearchChange={setSearchQuery}
                onSelectRow={setSelectedId}
                onUpdateStatus={updateStatus}
              />
            </>
          ) : activeTab === "candidates" ? (
            <CandidatesView user={user} />
          ) : (
            <JobSearchView />
          )}
        </main>
      </div>

      {reasonDialog ? (
        <RequestDetailsModal
          request={reasonDialog.request}
          {...REASON_DIALOGS[reasonDialog.action]}
          onClose={() => setReasonDialog(null)}
          onSend={sendReason}
        />
      ) : null}

      {chatOpen ? (
        <div className="hr-chatbot-popover" role="dialog" aria-label="HR Assistant">
          <strong>Doxa HR Assistant</strong>
          <p>
            You have {counts.Detailed} request(s) waiting for your decision and {counts.All} requests in total.
          </p>
        </div>
      ) : null}

      <button
        type="button"
        className="hr-chatbot-fab"
        aria-label="Open HR assistant"
        aria-expanded={chatOpen}
        onClick={() => setChatOpen((prev) => !prev)}
      >
        <img src={chatbotIcon} alt="" className="hr-chatbot-img" />
      </button>
    </div>
  );
}
