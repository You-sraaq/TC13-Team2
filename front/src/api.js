import { useCallback, useEffect, useState } from "react";

/** Calls to the Doxa API. The login cookie is sent automatically (same site, through the Vite proxy). */

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Returns the whole JSON body ({ data, pagination… }), or throws an ApiError with the API's message. */
export async function api(path, { method = "GET", body } = {}) {
  const isForm = body instanceof FormData;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: body && !isForm ? { "content-type": "application/json" } : undefined,
      body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Le serveur ne répond pas. Vérifiez que l'API est démarrée.");
  }
  if (response.status === 204) return null;
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const error = json?.error;
    throw new ApiError(response.status, error?.code, error?.message || "Erreur inattendue.", error?.details);
  }
  return json;
}

/**
 * Loads data when the component appears and whenever `deps` change. `reload()` loads it again.
 * Returns { data, error, loading, reload }.
 */
export function useApi(load, deps = []) {
  const [state, setState] = useState({ data: undefined, error: "", loading: true });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setState({ data, error: "", loading: false }),
      (err) => live && setState((prev) => ({ ...prev, error: errorText(err), loading: false }))
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...deps]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}

/** Shorthand for the `data` of a GET. */
export const get = async (path) => (await api(path)).data;

/** Text of an error, with the missing fields when the API lists them. */
export function errorText(error) {
  const details = Array.isArray(error?.details)
    ? error.details.map((d) => d.message).filter(Boolean)
    : [];
  return [error?.message || "Erreur inattendue.", ...details].join(" ");
}

export const HOME_BY_ROLE = {
  MANAGER: "/manager",
  DRH: "/hr",
  RECRUITER: "/recruiter",
  EVALUATION_COORDINATOR: "/internal-evaluator",
  EVALUATOR: "/evaluator",
};

export const ROLE_LABEL = {
  MANAGER: "Department Manager",
  DRH: "HR Director",
  RECRUITER: "Recruiter",
  EVALUATION_COORDINATOR: "Evaluation Coordinator",
  EVALUATOR: "Evaluator",
};

export const fullName = (person) => (person ? `${person.firstName} ${person.lastName}` : "");

export const formatDate = (value) => (value ? new Date(value).toLocaleDateString("fr-FR") : "—");

export const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString("fr-FR", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

/** Address of a stored document (the PDF opens in a new tab). */
export const documentUrl = (documentId) => `/api/documents/${documentId}/file`;
