import { useState } from "react";

/**
 * Three-stage request form. Step 1 validates role basics, step 2 collects the
 * hiring reason and responsibilities, and step 3 collects skills and submits.
 * The completed request is returned through the `onSubmitRequest` prop.
 */
const INITIAL_REQUEST = {
  jobTitle: "",
  department: "",
  posts: "",
  reason: "",
  responsibilities: "",
  essentialSkills: "",
  teachableSkills: "",
  minExperience: "",
};

export function NewRequestForm({ onSubmitRequest, onCancel }) {
  // Keep draft values while switching steps; `submitted` briefly shows feedback.
  const [form, setForm] = useState(INITIAL_REQUEST);
  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (error) setError("");
    if (submitted) setSubmitted(false);
  }

  function validateStepOne() {
    // Step 1 requires a role, department, and positive number of posts.
    if (!form.jobTitle.trim() || !form.department.trim()) {
      setError("Please enter a Job Title and Department.");
      return false;
    }
    const posts = Number(form.posts);
    if (!form.posts.trim() || !Number.isFinite(posts) || posts <= 0) {
      setError("Number of Posts must be a positive number.");
      return false;
    }
    return true;
  }

  function continueForm(event) {
    // Advance the stepper, or submit the finished request from step 3.
    event.preventDefault();
    if (step === 1 && !validateStepOne()) return;
    setError("");
    if (step < 3) setStep((current) => current + 1);
    else {
      const posts = Number(form.posts);
      onSubmitRequest({
        id: Date.now(),
        ...form,
        jobTitle: form.jobTitle.trim(),
        department: form.department.trim(),
        posts,
        status: "Pending",
      });
      setForm(INITIAL_REQUEST);
      setStep(1);
      setSubmitted(true);
      window.setTimeout(() => setSubmitted(false), 2500);
    }
  }

  function handleCancel() {
    // Discard the draft before asking the parent to close the request dialog.
    setForm(INITIAL_REQUEST);
    setStep(1);
    setError("");
    onCancel();
  }

  // Small field factory keeps all three steps using the same label/input markup.
  const field = (id, label, value, type = "text", options = {}) => (
    <div className={`hr-field ${options.full ? "hr-field--full" : ""}`} key={id}>
      <label htmlFor={id} className="hr-label">{label}</label>
      {options.textarea ? (
        <textarea id={id} className="hr-textarea" rows={4} value={value} onChange={(event) => updateField(options.name, event.target.value)} />
      ) : (
        <input id={id} type={type} inputMode={options.decimal ? "decimal" : undefined} min={options.decimal ? "0.0000001" : undefined} step={options.decimal ? "any" : undefined} className="hr-input" value={value} onChange={(event) => updateField(options.name, event.target.value)} />
      )}
    </div>
  );

  return (
    <form className={`hr-form hr-form--steps hr-form--step-${step}`} onSubmit={continueForm} noValidate>
      {/* The circles only show progress; Back and Continue control navigation. */}
      <div className="hr-stepper" aria-label={`Step ${step} of 3`}>
        {[1, 2, 3].map((number) => <span key={number} className={number === step ? "hr-step hr-step--active" : "hr-step"} aria-current={number === step ? "step" : undefined}>{number}</span>)}
      </div>

      <div className="hr-grid">
        {step === 1 ? <>
          {field("hr-job-title", "Job Title", form.jobTitle, "text", { name: "jobTitle", full: true })}
          {field("hr-department", "Department", form.department, "text", { name: "department", full: true })}
          {field("hr-posts", "Number of Posts", form.posts, "number", { name: "posts", full: true, decimal: true })}
        </> : null}
        {step === 2 ? <>
          {field("hr-reason", "Why are you hiring?", form.reason, "text", { name: "reason", full: true })}
          {field("hr-responsibilities", "Responsibilities", form.responsibilities, "text", { name: "responsibilities", full: true, textarea: true })}
        </> : null}
        {step === 3 ? <>
          {field("hr-essential-skills", "Essential skills", form.essentialSkills, "text", { name: "essentialSkills", full: true })}
          {field("hr-teachable-skills", "Skills we can teach", form.teachableSkills, "text", { name: "teachableSkills", full: true })}
        </> : null}
      </div>

      {error ? <p className="auth-error" role="alert">{error}</p> : null}
      <div className="hr-actions">
        <button type="button" className="hr-btn-cancel" onClick={step === 1 ? handleCancel : () => { setStep((current) => current - 1); setError(""); }}>{step === 1 ? "Cancel" : "Back"}</button>
        <button type="submit" className="hr-btn-submit">{step === 3 ? "Submit" : "Continue"}</button>
      </div>
      {submitted ? <p className="hr-submit-message" role="status" aria-live="polite">Submission successful</p> : null}
    </form>
  );
}
