import { useState } from "react";
import "../../styles/hr-job-search.css";

const INITIAL_STRATEGIES = [
  { id: 1, jobName: "Account Manager", channel: "Internal posting" },
  { id: 2, jobName: "Customer Support Agent", channel: "Job boards" },
  { id: 3, jobName: "Data Analyst", channel: "Professional networks" },
  { id: 4, jobName: "Digital Marketing Specialist", channel: "Recruitment firm" },
  { id: 5, jobName: "Sales Representative", channel: "Internal posting" },
];

export function JobSearchView() {
  const [decisions, setDecisions] = useState({});

  function handleDecision(id, status) {
    setDecisions((prev) => ({ ...prev, [id]: status }));
  }

  return (
    <>
      <header className="hr-header hr-job-search-header">
        <div>
          <h1 className="hr-title">Job Search</h1>
          <p className="hr-subtitle">You approve or deny the Strategies</p>
        </div>

        <button type="button" className="hr-job-search-bell" aria-label="Notifications">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M15 17H5l1.4-1.4A2 2 0 0 0 7 14.2V10a5 5 0 0 1 10 0v4.2a2 2 0 0 0 .6 1.4L19 17h-4zm-5 0v1a2 2 0 0 0 4 0v-1"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="hr-job-search-bell-dot" aria-hidden="true" />
        </button>
      </header>

      <div className="hr-job-search-list" role="list">
        {INITIAL_STRATEGIES.map((item) => {
          const decision = decisions[item.id] ?? null;

          return (
            <article key={item.id} className="hr-job-search-card" role="listitem">
              <div className="hr-job-search-col">
                <span className="hr-job-search-label">Job name</span>
                <p className="hr-job-search-title">{item.jobName}</p>
              </div>

              <div className="hr-job-search-col hr-job-search-col--center">
                <span className="hr-job-search-label">Search channel</span>
                <span className="hr-job-search-channel-pill">{item.channel}</span>
              </div>

              {decision ? (
                <div className="hr-job-search-status-col">
                  <span className="hr-job-search-label">Status</span>
                  <span
                    className={`hr-job-search-status-badge ${
                      decision === "approved"
                        ? "hr-job-search-status-badge--approved"
                        : "hr-job-search-status-badge--refused"
                    }`}
                  >
                    {decision === "approved" ? "Approved" : "Refused"}
                  </span>
                </div>
              ) : (
                <div className="hr-job-search-actions">
                  <button
                    type="button"
                    className="hr-job-search-btn hr-job-search-btn--approve"
                    onClick={() => handleDecision(item.id, "approved")}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className="hr-job-search-btn hr-job-search-btn--deny"
                    onClick={() => handleDecision(item.id, "refused")}
                  >
                    Deny
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
