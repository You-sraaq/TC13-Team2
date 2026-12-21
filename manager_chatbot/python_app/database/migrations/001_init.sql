CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recruitment_requests (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  owner_role TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'review', 'ready_for_drh')),
  current_step TEXT NOT NULL CHECK (current_step IN ('COLLECT', 'CHECK', 'CLARIFY', 'REVIEW', 'CONFIRM', 'FINALIZE')),
  current_version INTEGER NOT NULL DEFAULT 1,
  draft_json TEXT NOT NULL CHECK (json_valid(draft_json)),
  final_json TEXT,
  missing_fields_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(missing_fields_json)),
  ambiguities_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(ambiguities_json)),
  inconsistencies_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(inconsistencies_json)),
  clarifications_log_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(clarifications_log_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  confirmed_at TEXT,
  manager_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (manager_confirmed IN (0, 1)),
  CHECK (COALESCE((
    (status IN ('in_progress', 'review') AND final_json IS NULL AND confirmed_at IS NULL AND manager_confirmed = 0)
    OR
    (status = 'ready_for_drh'
      AND final_json IS NOT NULL
      AND json_valid(final_json)
      AND confirmed_at IS NOT NULL
      AND json_extract(final_json, '$.status') = 'ready_for_drh'
      AND json_type(final_json, '$.context.motif') = 'text'
      AND json_type(final_json, '$.context.department') = 'text'
      AND length(trim(json_extract(final_json, '$.context.department'))) >= 2
      AND json_type(final_json, '$.position.title') = 'text'
      AND length(trim(json_extract(final_json, '$.position.title'))) >= 3
      AND json_type(final_json, '$.position.headcount') = 'integer'
      AND json_extract(final_json, '$.position.headcount') >= 1
      AND json_type(final_json, '$.position.locations') = 'array'
      AND json_array_length(json_extract(final_json, '$.position.locations')) >= 1
      AND json_type(final_json, '$.position.workMode') = 'text'
      AND json_type(final_json, '$.missions') = 'array'
      AND json_array_length(json_extract(final_json, '$.missions')) >= 1
      AND json_type(final_json, '$.skills.required') = 'array'
      AND json_array_length(json_extract(final_json, '$.skills.required')) >= 1
      AND json_type(final_json, '$.profile.tools') = 'array'
      AND json_type(final_json, '$.profile.languages') = 'array'
      AND json_type(final_json, '$.confirmedAt') = 'text'
      AND length(trim(json_extract(final_json, '$.confirmedAt'))) > 0
      AND manager_confirmed = 1)
  ), 0))
);

CREATE INDEX IF NOT EXISTS idx_requests_owner ON recruitment_requests(owner_id);
CREATE INDEX IF NOT EXISTS idx_requests_status ON recruitment_requests(status);
CREATE INDEX IF NOT EXISTS idx_requests_confirmed_at ON recruitment_requests(confirmed_at);

CREATE TABLE IF NOT EXISTS recruitment_request_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'updated', 'modified_before_confirm', 'confirmed')),
  changed_by TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  change_summary TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(request_id, version),
  FOREIGN KEY (request_id) REFERENCES recruitment_requests(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_versions_request ON recruitment_request_versions(request_id);

CREATE TABLE IF NOT EXISTS conversation_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('manager', 'assistant', 'system')),
  content TEXT NOT NULL,
  step TEXT,
  metadata_json TEXT CHECK (metadata_json IS NULL OR json_valid(metadata_json)),
  created_at TEXT NOT NULL,
  FOREIGN KEY (request_id) REFERENCES recruitment_requests(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_messages_request ON conversation_messages(request_id, id);

