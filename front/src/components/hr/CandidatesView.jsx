import { useState } from "react";
import { INITIAL_HR_CANDIDATES } from "../../data/hrCandidates.js";
import {
  CandidateNoteModal,
  CandidateReportModal,
} from "./CandidateDialogs.jsx";
import "../../styles/hr-candidates.css";

function buildFallbackPdf(candidate) {
  const safe = (str) => String(str).replace(/[()\\]/g, "\\$&");
  const lines = [
    `${candidate.name} - Curriculum Vitae`,
    `Target Position: ${candidate.role}`,
    `Assessor Evaluation: ${candidate.score}`,
    `Summary: ${candidate.summary}`,
  ];
  const textOps = lines
    .map((line, i) => `1 0 0 1 54 ${740 - i * 24} Tm (${safe(line)}) Tj`)
    .join("\n");
  const stream = `BT\n/F1 12 Tf\n${textOps}\nET`;
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj",
    `4 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj + "\n";
  }
  const xrefPos = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}

export function CandidatesView() {
  const [notesById, setNotesById] = useState({});
  const [noteCandidate, setNoteCandidate] = useState(null);
  const [reportCandidate, setReportCandidate] = useState(null);

  function handleSaveNote(id, text) {
    setNotesById((prev) => ({ ...prev, [id]: text }));
    setNoteCandidate(null);
  }

  function handleDownloadResume(candidate) {
    const filename = `${candidate.name.toLowerCase().replace(/\s+/g, "-")}-cv.pdf`;
    const link = document.createElement("a");
    if (candidate.resumeUrl) {
      link.href = candidate.resumeUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }
    const url = URL.createObjectURL(buildFallbackPdf(candidate));
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <header className="hr-header">
        <h1 className="hr-title">Candidates</h1>
        <p className="hr-subtitle">You choose the candidates</p>
      </header>

      <div className="hr-candidates-list" role="list">
        {INITIAL_HR_CANDIDATES.map((candidate, index) => (
          <article
            key={candidate.id}
            className="hr-candidate-card"
            role="listitem"
          >
            <div className="hr-candidate-name-col">
              {index === 0 ? (
                <span className="hr-candidate-label">Name</span>
              ) : null}
              <p className="hr-candidate-name">{candidate.name}</p>
            </div>

            <div className="hr-candidate-eval-col">
              <span className="hr-candidate-label">Assessor Evaluation</span>
              <span className="hr-candidate-score">{candidate.score}</span>
            </div>

            <div className="hr-candidate-actions">
              <button
                type="button"
                className="hr-candidate-btn hr-candidate-btn--note"
                onClick={() => setNoteCandidate(candidate)}
              >
                Note
              </button>
              <button
                type="button"
                className="hr-candidate-btn hr-candidate-btn--note"
                onClick={() => handleDownloadResume(candidate)}
              >
                Resume
              </button>
              <button
                type="button"
                className="hr-candidate-btn hr-candidate-btn--report"
                onClick={() => setReportCandidate(candidate)}
              >
                Report
              </button>
            </div>
          </article>
        ))}
      </div>

      {noteCandidate ? (
        <CandidateNoteModal
          key={`${noteCandidate.id}-${notesById[noteCandidate.id] ?? ""}`}
          candidate={noteCandidate}
          savedNote={notesById[noteCandidate.id] || ""}
          onClose={() => setNoteCandidate(null)}
          onSave={handleSaveNote}
        />
      ) : null}

      <CandidateReportModal
        candidate={reportCandidate}
        onClose={() => setReportCandidate(null)}
      />
    </>
  );
}
