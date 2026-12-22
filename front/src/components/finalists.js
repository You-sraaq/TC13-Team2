import { get } from "../api.js";

/**
 * Candidates who reached the evaluation, with their latest results: one entry per application,
 * taken from the last evaluation round that includes it.
 */
export async function loadFinalists() {
  const requests = await get("/requests?status=APPROVED&limit=100");
  const perRequest = await Promise.all(
    requests.map(async (request) => {
      const rounds = await get(`/requests/${request.id}/rounds`);
      const byApplication = new Map();
      for (const round of rounds) {
        for (const result of round.results) byApplication.set(result.applicationId, { ...result, round });
      }
      return [...byApplication.values()].map((result) => ({ ...result, request }));
    })
  );
  return perRequest.flat().sort((a, b) => (b.average ?? 0) - (a.average ?? 0));
}

export const scoreText = (average) => (average == null ? "—" : `${Number(average).toFixed(1)}/5`);

export const STATUS_TEXT = {
  RECEIVED: "Received",
  PRESELECTED: "Waiting for decision",
  ACCEPTED: "Accepted",
  REFUSED: "Refused",
};

export const AGREEMENT_TEXT = {
  WAITING: "Waiting for both opinions",
  AGREED_TO_ACCEPT: "Both agree to accept",
  AGREED_TO_REFUSE: "Both agree to refuse",
  DISAGREEMENT: "Disagreement",
  INSUFFICIENT_INFO: "More information needed",
};

export const VERDICT_TEXT = { ACCEPT: "Accept", REFUSE: "Refuse", INSUFFICIENT_INFO: "More information needed" };

/** Opens the first CV of an application in a new tab. */
export async function openResume(applicationId) {
  const application = await get(`/applications/${applicationId}`);
  const document = application.documents.find((d) => d.type === "CV") ?? application.documents[0];
  if (!document) throw new Error("Aucun document pour ce candidat.");
  window.open(`/api/documents/${document.id}/file`, "_blank", "noopener");
}
