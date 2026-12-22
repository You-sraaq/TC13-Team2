import { useState } from "react";

export function RequestNotification({
  request,
  onApprove,
  onDeny,
  onAskDetails,
}) {
  const [expanded, setExpanded] = useState(false);

  if (!request) return null;

  return (
    <div className="hr-notif-card">
      <div className="hr-notif-main">
        <div className="hr-notif-text">
          <h2 className="hr-notif-title">Needs your approval</h2>
          <p className="hr-notif-desc">
            {request.position} - {request.managerName} - Approve, deny or ask for details
          </p>
          <button
            type="button"
            className="hr-see-more"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? "See less" : "See more..."}
          </button>

          {expanded ? (
            <div className="hr-notif-details">
              <span>Seats: {request.seats}</span>
              <span>Date: {request.date}</span>
              <span>Status: {request.status}</span>
              {request.notes ? <span>Notes: {request.notes}</span> : null}
            </div>
          ) : null}
        </div>

        <div className="hr-notif-actions">
          <button
            type="button"
            className="hr-btn hr-btn--approve"
            onClick={() => onApprove(request.id)}
          >
            Approve
          </button>
          <button
            type="button"
            className="hr-btn hr-btn--details"
            onClick={() => onAskDetails(request)}
          >
            Ask for details
          </button>
          <button
            type="button"
            className="hr-btn hr-btn--deny"
            onClick={() => onDeny(request.id)}
          >
            Deny
          </button>
        </div>
      </div>
    </div>
  );
}
