import { useState } from "react";
import { api, errorText } from "../api.js";

/**
 * Three-stage request form. Step 1 holds the post, cities and dates, step 2 the reason and
 * responsibilities, step 3 the skills. Submitting saves the request and sends it to the DRH.
 * With `request`, it edits a draft or a request the DRH sent back, then sends it again.
 */
const EMPTY_FORM = {
  jobTitle: "",
  locations: [{ city: "", positions: "1" }],
  desiredStartDate: "",
  minExperience: "",
  reason: "",
  responsibilities: "",
  essentialSkills: "",
  teachableSkills: "",
};

const skillNames = (request, level) =>
  request.skills
    .filter((s) => s.level === level)
    .map((s) => s.name)
    .join(", ");

function formFrom(request) {
  if (!request) return EMPTY_FORM;
  return {
    jobTitle: request.title,
    locations: request.locations.length
      ? request.locations.map((l) => ({ city: l.city, positions: String(l.positions) }))
      : EMPTY_FORM.locations,
    desiredStartDate: request.desiredStartDate ?? "",
    minExperience: request.minExperienceYears == null ? "" : String(request.minExperienceYears),
    reason: request.justification ?? "",
    responsibilities: request.missions.join("\n"),
    essentialSkills: skillNames(request, "ESSENTIAL"),
    teachableSkills: skillNames(request, "TRAINABLE"),
  };
}

const splitList = (text, separator) =>
  [...new Set(text.split(separator).map((item) => item.trim()).filter(Boolean))];

export function NewRequestForm({ user, request, returnReason, onSubmitRequest, onCancel }) {
  const [form, setForm] = useState(() => formFrom(request));
  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  // Id of the saved request: if sending fails, the next try updates this draft instead of creating another.
  const [savedId, setSavedId] = useState(request?.id ?? null);

  function updateField(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (error) setError("");
  }

  function updateLocation(index, field, value) {
    setForm((prev) => ({
      ...prev,
      locations: prev.locations.map((l, i) => (i === index ? { ...l, [field]: value } : l)),
    }));
    if (error) setError("");
  }

  function validateStepOne() {
    if (!form.jobTitle.trim()) {
      setError("Please enter a Job Title.");
      return false;
    }
    const cities = form.locations.filter((l) => l.city.trim());
    if (!cities.length) {
      setError("Add at least one city.");
      return false;
    }
    if (cities.some((l) => !Number.isInteger(Number(l.positions)) || Number(l.positions) < 1)) {
      setError("Each city needs a whole number of posts (at least 1).");
      return false;
    }
    if (new Set(cities.map((l) => l.city.trim().toLowerCase())).size !== cities.length) {
      setError("A city can only appear once.");
      return false;
    }
    if (!form.desiredStartDate) {
      setError("Please choose the desired start date.");
      return false;
    }
    return true;
  }

  function validateStepTwo() {
    const years = Number(form.minExperience);
    if (form.minExperience === "" || !Number.isInteger(years) || years < 0 || years > 50) {
      setError("Minimum experience must be a whole number of years (0 to 50).");
      return false;
    }
    if (!form.reason.trim() || !splitList(form.responsibilities, "\n").length) {
      setError("Please explain why you are hiring and list at least one responsibility.");
      return false;
    }
    return true;
  }

  function toBody() {
    const essential = splitList(form.essentialSkills, ",").map((name) => ({ name, level: "ESSENTIAL" }));
    const taken = new Set(essential.map((s) => s.name.toLowerCase()));
    const trainable = splitList(form.teachableSkills, ",")
      .filter((name) => !taken.has(name.toLowerCase()))
      .map((name) => ({ name, level: "TRAINABLE" }));
    return {
      title: form.jobTitle.trim(),
      justification: form.reason.trim(),
      missions: splitList(form.responsibilities, "\n"),
      locations: form.locations
        .filter((l) => l.city.trim())
        .map((l) => ({ city: l.city.trim(), positions: Number(l.positions) })),
      minExperienceYears: Number(form.minExperience),
      desiredStartDate: form.desiredStartDate,
      skills: [...essential, ...trainable],
    };
  }

  async function continueForm(event) {
    event.preventDefault();
    if (step === 1 && !validateStepOne()) return;
    if (step === 2 && !validateStepTwo()) return;
    setError("");
    if (step < 3) return setStep((current) => current + 1);
    if (!splitList(form.essentialSkills, ",").length) {
      return setError("Please list at least one essential skill.");
    }
    setSending(true);
    try {
      // The request is saved first, then sent: if sending fails, the draft is kept.
      let id = savedId;
      if (id) await api(`/requests/${id}`, { method: "PATCH", body: toBody() });
      else {
        id = (await api("/requests", { method: "POST", body: toBody() })).data.id;
        setSavedId(id);
      }
      await api(`/requests/${id}/submit`, { method: "POST" });
      onSubmitRequest();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  const field = (id, label, value, type = "text", options = {}) => (
    <div className={`hr-field ${options.full ? "hr-field--full" : ""}`} key={id}>
      <label htmlFor={id} className="hr-label">
        {label}
      </label>
      {options.textarea ? (
        <textarea
          id={id}
          className="hr-textarea"
          rows={4}
          value={value}
          placeholder={options.placeholder}
          onChange={(event) => updateField(options.name, event.target.value)}
        />
      ) : (
        <input
          id={id}
          type={type}
          className="hr-input"
          value={value}
          min={options.min}
          step={options.step}
          placeholder={options.placeholder}
          readOnly={options.readOnly}
          onChange={(event) => updateField(options.name, event.target.value)}
        />
      )}
    </div>
  );

  return (
    <form className={`hr-form hr-form--steps hr-form--step-${step}`} onSubmit={continueForm} noValidate>
      <div className="hr-stepper" aria-label={`Step ${step} of 3`}>
        {[1, 2, 3].map((number) => (
          <span
            key={number}
            className={number === step ? "hr-step hr-step--active" : "hr-step"}
            aria-current={number === step ? "step" : undefined}
          >
            {number}
          </span>
        ))}
      </div>

      {returnReason ? <p className="dx-info">HR asked: {returnReason}</p> : null}

      <div className="hr-grid">
        {step === 1 ? (
          <>
            {field("hr-job-title", "Job Title", form.jobTitle, "text", { name: "jobTitle", full: true })}
            {field("hr-department", "Department", user?.department ?? "", "text", { full: true, readOnly: true })}
            <div className="hr-field hr-field--full">
              <span className="hr-label">Cities and number of posts</span>
              {form.locations.map((location, index) => (
                <div key={index} className="dx-row" style={{ margin: "4px 0", flexWrap: "nowrap" }}>
                  <input
                    className="hr-input"
                    aria-label={`City ${index + 1}`}
                    placeholder="City"
                    value={location.city}
                    onChange={(e) => updateLocation(index, "city", e.target.value)}
                  />
                  <input
                    className="hr-input"
                    style={{ maxWidth: 110 }}
                    type="number"
                    min="1"
                    step="1"
                    aria-label={`Posts in city ${index + 1}`}
                    value={location.positions}
                    onChange={(e) => updateLocation(index, "positions", e.target.value)}
                  />
                  {form.locations.length > 1 ? (
                    <button
                      type="button"
                      className="dx-btn dx-btn--light"
                      aria-label={`Remove city ${index + 1}`}
                      onClick={() =>
                        setForm((prev) => ({ ...prev, locations: prev.locations.filter((_, i) => i !== index) }))
                      }
                    >
                      ×
                    </button>
                  ) : null}
                </div>
              ))}
              <button
                type="button"
                className="dx-btn dx-btn--light"
                style={{ justifySelf: "start" }}
                onClick={() =>
                  setForm((prev) => ({ ...prev, locations: [...prev.locations, { city: "", positions: "1" }] }))
                }
              >
                + Add a city
              </button>
            </div>
            {field("hr-start-date", "Desired start date", form.desiredStartDate, "date", {
              name: "desiredStartDate",
              full: true,
            })}
          </>
        ) : null}
        {step === 2 ? (
          <>
            {field("hr-reason", "Why are you hiring?", form.reason, "text", { name: "reason", full: true })}
            {field("hr-responsibilities", "Responsibilities (one per line)", form.responsibilities, "text", {
              name: "responsibilities",
              full: true,
              textarea: true,
            })}
            {field("hr-min-experience", "Minimum experience (years)", form.minExperience, "number", {
              name: "minExperience",
              full: true,
              min: "0",
              step: "1",
            })}
          </>
        ) : null}
        {step === 3 ? (
          <>
            {field("hr-essential-skills", "Essential skills (separated by commas)", form.essentialSkills, "text", {
              name: "essentialSkills",
              full: true,
            })}
            {field("hr-teachable-skills", "Skills we can teach (separated by commas)", form.teachableSkills, "text", {
              name: "teachableSkills",
              full: true,
            })}
          </>
        ) : null}
      </div>

      {error ? (
        <p className="auth-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="hr-actions">
        <button
          type="button"
          className="hr-btn-cancel"
          onClick={
            step === 1
              ? onCancel
              : () => {
                  setStep((current) => current - 1);
                  setError("");
                }
          }
        >
          {step === 1 ? "Cancel" : "Back"}
        </button>
        <button type="submit" className="hr-btn-submit" disabled={sending}>
          {step === 3 ? (sending ? "Sending…" : "Submit") : "Continue"}
        </button>
      </div>
    </form>
  );
}
