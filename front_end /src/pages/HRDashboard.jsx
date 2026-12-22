import { useMemo, useState } from "react";
import { CandidatesView } from "../components/hr/CandidatesView.jsx";
import { HRSidebar } from "../components/hr/HRSidebar.jsx";
import { RequestsTable } from "../components/hr/RequestsTable.jsx";
import { INITIAL_HR_REQUESTS } from "../data/hrRequests.js";
import chatbotIcon from "../assets/chatbot-icon.png";
import "../styles/hr-dashboard.css";

export default function HRDashboard({ onLogout }) {
  const [activeTab, setActiveTab] = useState("requests");
  const [requests, setRequests] = useState(INITIAL_HR_REQUESTS);
  const [activeFilter, setActiveFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState(INITIAL_HR_REQUESTS[0].id);
  const [chatOpen, setChatOpen] = useState(false);

  const counts = useMemo(() => {
    const result = {
      All: requests.length,
      Approved: 0,
      Pending: 0,
      Refused: 0,
      Detailed: 0,
    };
    for (const req of requests) {
      if (result[req.status] !== undefined) {
        result[req.status] += 1;
      }
    }
    return result;
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((req) => {
      const matchesStatus = activeFilter === "All" || req.status === activeFilter;
      const matchesQuery =
        !q ||
        req.position.toLowerCase().includes(q) ||
        req.managerName.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [requests, activeFilter, searchQuery]);

  function updateStatus(id, nextStatus) {
    setRequests((prev) =>
      prev.map((req) => (req.id === id ? { ...req, status: nextStatus } : req))
    );
  }

  return (
    <div className="hr-shell">
      <div className="hr-layout">
        <HRSidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onLogout={onLogout}
        />

        <main className="hr-main">
          {activeTab === "requests" ? (
            <>
              <header className="hr-header">
                <h1 className="hr-title">Requests</h1>
                <p className="hr-subtitle">Your received requests.</p>
              </header>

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
          ) : (
            <CandidatesView />
          )}
        </main>
      </div>

      {chatOpen ? (
        <div className="hr-chatbot-popover" role="dialog" aria-label="HR Assistant">
          <strong>Doxa HR Assistant</strong>
          <p>
            You have {counts.Pending} pending request(s) and {counts.All} total requests.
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
