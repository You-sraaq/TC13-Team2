import { Fragment, useState } from "react";
import { FILTER_OPTIONS } from "../../data/hrRequests.js";

const DISPLAY_LABEL = {
  Pending: "Detailed",
  Detailed: "Pending",
};

function getDisplayLabel(status) {
  return DISPLAY_LABEL[status] || status;
}

export function RequestsTable({
  requests,
  counts,
  activeFilter,
  searchQuery,
  selectedId,
  onFilterChange,
  onSearchChange,
  onSelectRow,
  onUpdateStatus,
}) {
  const [toggledIds, setToggledIds] = useState({});

  function toggleRowExpand(id, e) {
    e.stopPropagation();
    setToggledIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="hr-table-card">
      <div className="hr-table-toolbar">
        <div className="hr-filters" role="group" aria-label="Filter requests by status">
          {FILTER_OPTIONS.map((filter) => (
            <button
              key={filter}
              type="button"
              className={`hr-filter-pill ${activeFilter === filter ? "is-active" : ""}`}
              onClick={() => onFilterChange(filter)}
            >
              <span>{getDisplayLabel(filter)}</span>
              <span className="hr-filter-count">{counts[filter]}</span>
            </button>
          ))}
        </div>

        <input
          type="search"
          className="hr-search-input"
          placeholder="Search"
          aria-label="Search by position or manager name"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      <div className="hr-table-scroll">
        <table className="hr-table">
          <thead>
            <tr>
              <th>Position</th>
              <th className="is-center">Seats</th>
              <th className="is-center">Date</th>
              <th className="is-center">Status</th>
              <th className="is-right">Manager&apos;s name</th>
            </tr>
          </thead>
          <tbody>
            {requests.length === 0 ? (
              <tr>
                <td colSpan={5} className="hr-empty-row">
                  No matching requests found.
                </td>
              </tr>
            ) : (
              requests.map((req) => {
                const isDetailed = req.status === "Detailed";
                const isExpanded = isDetailed
                  ? !toggledIds[req.id]
                  : Boolean(toggledIds[req.id]);

                return (
                  <Fragment key={req.id}>
                    <tr
                      className={`${req.id === selectedId ? "is-selected" : ""} ${
                        isExpanded ? "hr-row-detailed" : ""
                      }`}
                      onClick={() => onSelectRow(req.id)}
                    >
                      <td className="hr-cell-strong">
                        <div>{req.position}</div>
                        <div className="hr-row-sub">
                          {req.department} - {req.managerName}
                        </div>
                        {!isExpanded ? (
                          <button
                            type="button"
                            className="hr-see-more hr-row-toggle"
                            aria-expanded={false}
                            onClick={(e) => toggleRowExpand(req.id, e)}
                          >
                            See more...
                          </button>
                        ) : null}
                      </td>
                      <td className="is-center">{req.seats}</td>
                      <td className="is-center">{req.date}</td>
                      <td className="is-center">
                        <span
                          className={`hr-status-badge hr-status-badge--${req.status.toLowerCase()}`}
                        >
                          {getDisplayLabel(req.status)}
                        </span>
                      </td>
                      <td className="is-right hr-cell-strong">{req.managerName}</td>
                    </tr>

                    {isExpanded ? (
                      <tr className="hr-row-expanded">
                        <td colSpan={5}>
                          <div className="hr-row-details-wrap">
                            <div className="hr-row-details-left">
                              <p className="hr-row-details-text">{req.notes}</p>
                              <button
                                type="button"
                                className="hr-see-more"
                                aria-expanded={true}
                                onClick={(e) => toggleRowExpand(req.id, e)}
                              >
                                See less
                              </button>
                            </div>

                            {isDetailed ? (
                              <div className="hr-row-details-actions">
                                <button
                                  type="button"
                                  className="hr-btn hr-btn--approve"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onUpdateStatus(req.id, "Approved");
                                  }}
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="hr-btn hr-btn--details"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onUpdateStatus(req.id, "Pending");
                                  }}
                                >
                                  Ask for details
                                </button>
                                <button
                                  type="button"
                                  className="hr-btn hr-btn--deny"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onUpdateStatus(req.id, "Refused");
                                  }}
                                >
                                  Deny
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
