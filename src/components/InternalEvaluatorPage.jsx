import { useState } from "react";
import managerBackground from "../assets/requests-background.svg";
import badgeIcon from "../assets/badge-icon.svg";
import chatSidebarIcon from "../assets/chat-sidebar.svg";
import chatExpandIcon from "../assets/chat-expand.svg";
import chatbotBotIcon from "../assets/chatbot-bot.svg";

/** Internal evaluator appointment workspace with an embedded scheduling assistant. */
export function InternalEvaluatorPage({ user, onSignOut }) {
  const [question, setQuestion] = useState("");
  const [assistantVisible, setAssistantVisible] = useState(true);
  const [assistantSidebarOpen, setAssistantSidebarOpen] = useState(false);
  const [scheduleMode, setScheduleMode] = useState("");

  return (
    <div className="manager-page evaluator-page" style={{ "--manager-background": `url(${managerBackground})` }}>
      <aside className="manager-sidebar evaluator-sidebar" aria-label="Evaluator navigation">
        <div className="manager-profile">
          <div className="recruiter-avatar" aria-hidden="true"><i /></div>
          <p className="manager-name">{user?.name || "Internal Evaluator"}</p>
          <p className="manager-role">Internal Evaluator</p>
        </div>
        <nav className="manager-nav">
          <button type="button" className="manager-nav-item manager-nav-item--active" aria-current="page">
            <span className="manager-nav-icon" aria-hidden="true">⌂</span><span>Appointment</span>
          </button>
          <button type="button" className="manager-nav-item manager-logout" onClick={onSignOut}><span>Log out</span></button>
        </nav>
      </aside>
      <main className="manager-main evaluator-main">
        <header className="manager-header evaluator-header">
          <div><h1 className="manager-title">Appointment</h1><p className="manager-subtitle">Assigning appointments to candidates</p></div>
          <button type="button" className="manager-bell" aria-label="Notifications"><img className="manager-bell-icon" src={badgeIcon} alt="" /></button>
        </header>

        {assistantVisible ? <section className="evaluator-assistant" aria-label="Scheduling assistant">
          <button type="button" className="evaluator-sidebar-toggle" aria-label="Toggle assistant sidebar" aria-expanded={assistantSidebarOpen} onClick={() => setAssistantSidebarOpen((value) => !value)}><img src={chatSidebarIcon} alt="" /></button>
          {assistantSidebarOpen ? <aside className="evaluator-assistant-sidebar"><button type="button" onClick={() => setQuestion("")}>＋ New chat</button><span>History</span></aside> : null}
          <button type="button" className="evaluator-expand" disabled aria-label="Expand assistant disabled"><img src={chatExpandIcon} alt="" /></button>
          <button type="button" className="evaluator-close" onClick={() => setAssistantVisible(false)} aria-label="Close assistant">×</button>
          <img className="evaluator-bot" src={chatbotBotIcon} alt="" aria-hidden="true" />
          <h2>Ask our AI anything</h2>
          <p className="evaluator-answer">Two assessors can cover SQL. Rania Belhadj (SQL, Power BI, Domain knowledge) is free Tuesday 22 Dec at 10:30, Wednesday 23 Dec at 09:00 and Thursday 24 Dec at 10:00. Mehdi Cherifi (Software architecture, Databases, APIs, SQL) is free Tuesday 22 Dec at 09:00, 10:30 and 14:00, and Wednesday 23 Dec at 09:00 and 11:00. Rania is the only one who also covers Power BI, but she has just three free slots, so I suggest booking her first. Do you want me to propose a schedule for the Credit Risk Analyst interviews?</p>
          <div className="evaluator-schedule-actions">
            <button type="button" className={scheduleMode === "manual" ? "is-selected" : ""} onClick={() => setScheduleMode("manual")}>Manually</button>
            <button type="button" className={scheduleMode === "automatic" ? "is-selected" : ""} onClick={() => setScheduleMode("automatic")}>Automatically</button>
          </div>
          {scheduleMode ? <p className="evaluator-schedule-status">{scheduleMode === "manual" ? "Manual scheduling selected." : "Automatic scheduling selected."}</p> : null}
          <form className="evaluator-question-form" onSubmit={(event) => { event.preventDefault(); setQuestion(""); }}>
            <input aria-label="Ask the scheduling assistant" placeholder="Ask me anything about your projects" value={question} onChange={(event) => setQuestion(event.target.value)} />
            <button type="submit" aria-label="Send question"><svg viewBox="0 0 40 40" aria-hidden="true"><path d="M5 4 35 20 5 36l5-14 15-2-15-2L5 4Z" /></svg></button>
          </form>
        </section> : <button type="button" className="evaluator-reopen" onClick={() => setAssistantVisible(true)}>Open scheduling assistant</button>}
      </main>
    </div>
  );
}
