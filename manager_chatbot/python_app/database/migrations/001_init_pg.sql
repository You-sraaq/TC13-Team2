CREATE TABLE IF NOT EXISTS recruitment_requests (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  owner_role TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'review', 'ready_for_drh')),
  current_step TEXT NOT NULL CHECK (current_step IN ('COLLECT', 'CHECK', 'CLARIFY', 'REVIEW', 'CONFIRM', 'FINALIZE')),
  current_version INTEGER NOT NULL DEFAULT 1,
  draft_json JSONB NOT NULL,
  final_json JSONB,
  missing_fields_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ambiguities_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  inconsistencies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  clarifications_log_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  confirmed_at TEXT,
  manager_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK (
    (status IN ('in_progress', 'review') AND final_json IS NULL AND confirmed_at IS NULL AND manager_confirmed = FALSE)
    OR
    (
      status = 'ready_for_drh'
      AND final_json IS NOT NULL
      AND confirmed_at IS NOT NULL
      AND manager_confirmed = TRUE
      AND final_json->>'status' = 'ready_for_drh'
      AND length(trim(coalesce(final_json->'context'->>'department', ''))) >= 2
      AND length(trim(coalesce(final_json->'position'->>'title', ''))) >= 3
      AND coalesce((final_json->'position'->>'headcount')::integer, 0) >= 1
      AND jsonb_array_length(coalesce(final_json->'position'->'locations', '[]'::jsonb)) >= 1
      AND jsonb_array_length(coalesce(final_json->'missions', '[]'::jsonb)) >= 1
      AND jsonb_array_length(coalesce(final_json->'skills'->'required', '[]'::jsonb)) >= 1
      AND length(trim(coalesce(final_json->>'confirmedAt', ''))) > 0
    )
  )
);

CREATE INDEX IF NOT EXISTS idx_mgr_requests_owner ON recruitment_requests(owner_id);
CREATE INDEX IF NOT EXISTS idx_mgr_requests_status ON recruitment_requests(status);
CREATE INDEX IF NOT EXISTS idx_mgr_requests_confirmed_at ON recruitment_requests(confirmed_at);

CREATE TABLE IF NOT EXISTS recruitment_request_versions (
  id SERIAL PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES recruitment_requests(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'updated', 'modified_before_confirm', 'confirmed')),
  changed_by TEXT NOT NULL,
  snapshot_json JSONB NOT NULL,
  change_summary TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(request_id, version)
);
CREATE INDEX IF NOT EXISTS idx_mgr_versions_request ON recruitment_request_versions(request_id);

CREATE TABLE IF NOT EXISTS conversation_messages (
  id SERIAL PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES recruitment_requests(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('manager', 'assistant', 'system')),
  content TEXT NOT NULL,
  step TEXT,
  metadata_json JSONB,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mgr_messages_request ON conversation_messages(request_id, id);
