import { useState } from "react";

export function RequestDetailsModal({
  request,
  onClose,
  onSend,
  title = "Ask for details",
  submitLabel = "Send request",
  placeholder = "Write your question for the manager...",
}) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  if (!request) return null;

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) {
      setError("Please write a message for the manager.");
      return;
    }
    onSend(request.id, trimmed);
    setMessage("");
    setError("");
  }

  return (
    <div className="hr-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="hr-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hr-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="hr-modal-title" className="hr-modal-title">
          {title}
        </h2>
        <p className="hr-modal-sub">
          {request.position} — {request.managerName}
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <textarea
            className="hr-modal-textarea"
            rows={4}
            placeholder={placeholder}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (error) setError("");
            }}
          />
          {error ? (
            <p className="auth-error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="hr-modal-actions">
            <button type="button" className="hr-btn hr-btn--details" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="hr-btn hr-btn--primary">
              {submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
