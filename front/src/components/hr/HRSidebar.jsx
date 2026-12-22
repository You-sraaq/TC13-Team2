export function HRSidebar({ user, activeTab, onSelectTab, onLogout }) {
  return (
    <aside className="hr-sidebar" aria-label="HR navigation">
      <div className="hr-profile">
        <div className="hr-avatar" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="8.5" r="4" fill="#ef5b4c" />
            <path
              d="M5 19.5c0-3.3 3.1-5.5 7-5.5s7 2.2 7 5.5"
              fill="#ef5b4c"
            />
          </svg>
        </div>
        <p className="hr-profile-name">{user?.name}</p>
        <p className="hr-profile-dept">{user?.roleLabel}</p>
      </div>

      <nav className="hr-nav">
        <button
          type="button"
          className={`hr-nav-item ${activeTab === "requests" ? "is-active" : ""}`}
          onClick={() => onSelectTab("requests")}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1v-9.5z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
          <span>Requests</span>
        </button>

        <button
          type="button"
          className={`hr-nav-item ${activeTab === "candidates" ? "is-active" : ""}`}
          onClick={() => onSelectTab("candidates")}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 2.5L20 7v10l-8 4.5L4 17V7l8-4.5z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M4 7l8 4.5L20 7M12 11.5V21.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
          <span>Candidates</span>
        </button>

        <button
          type="button"
          className={`hr-nav-item ${activeTab === "job-search" ? "is-active" : ""}`}
          onClick={() => onSelectTab("job-search")}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect
              x="3"
              y="7"
              width="18"
              height="13"
              rx="2"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <path
              d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <circle cx="11.5" cy="13" r="2.5" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M13.5 15l2 2"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          <span>Job Search</span>
        </button>
      </nav>

      <button type="button" className="hr-logout-btn" onClick={onLogout}>
        Log out
      </button>
    </aside>
  );
}
