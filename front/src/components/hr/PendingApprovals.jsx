import { fullName, get, useApi } from "../../api.js";

const CHANNEL_TEXT = {
  INTERNAL: "Internal posting",
  JOB_PLATFORM: "Job boards",
  PROFESSIONAL_NETWORK: "Professional networks",
  AGENCY: "Recruitment firm",
};

/** Job profiles and search channels the recruiter sent for approval, on the approved requests. */
async function loadPending() {
  const requests = (await get("/requests?status=APPROVED&limit=100")).filter((r) => !r.closedAt);
  const items = await Promise.all(
    requests.map(async (request) => {
      const [profile, strategy] = await Promise.all([
        get(`/requests/${request.id}/profile`),
        get(`/requests/${request.id}/strategy`),
      ]);
      const row = { id: request.id, position: request.title, managerName: fullName(request.manager) };
      const pending = [];
      if (profile.latest?.status === "SUBMITTED") {
        const skills = profile.latest.skills.map((s) => (s.level === "ESSENTIAL" ? s.name : `${s.name} (trainable)`));
        pending.push({ kind: "profile", row, title: "Job profile", text: `${profile.latest.title} · ${skills.join(", ")}` });
      }
      if (strategy?.status === "SUBMITTED") {
        const channels = strategy.channels.map((c) => CHANNEL_TEXT[c]).join(", ");
        const agency = strategy.agencyName ? ` (${strategy.agencyName})` : "";
        pending.push({ kind: "strategy", row, title: "Search channels", text: `${channels}${agency} · ${strategy.justification}` });
      }
      return pending;
    })
  );
  return items.flat();
}

/** `version` changes after each decision, so the list is loaded again. */
export function PendingApprovals({ version, onApprove, onReturn }) {
  const { data } = useApi(loadPending, [version]);
  if (!data?.length) return null;
  return (
    <section className="hr-table-card" style={{ marginBottom: 20, padding: 20 }} aria-label="Waiting for your approval">
      <h2 style={{ margin: "0 0 10px", fontSize: 18 }}>Waiting for your approval</h2>
      {data.map((item) => (
        <div key={`${item.kind}-${item.row.id}`} className="dx-row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
          <div>
            <b>
              {item.title} — {item.row.position}
            </b>
            <div className="dx-muted">{item.text}</div>
          </div>
          <div className="dx-row" style={{ margin: 0, flexWrap: "nowrap" }}>
            <button type="button" className="dx-btn dx-btn--green" onClick={() => onApprove(item)}>
              Approve
            </button>
            <button type="button" className="dx-btn dx-btn--light" onClick={() => onReturn(item)}>
              Return
            </button>
          </div>
        </div>
      ))}
    </section>
  );
}
