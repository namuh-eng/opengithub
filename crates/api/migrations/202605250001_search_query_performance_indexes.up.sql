CREATE INDEX IF NOT EXISTS search_documents_kind_updated_idx
ON search_documents (kind, updated_at DESC);

CREATE INDEX IF NOT EXISTS search_documents_kind_visibility_updated_idx
ON search_documents (kind, visibility, updated_at DESC);

CREATE INDEX IF NOT EXISTS search_documents_code_branch_language_updated_idx
ON search_documents (branch, lower(language), updated_at DESC)
WHERE kind = 'code';

CREATE INDEX IF NOT EXISTS search_documents_collaboration_state_updated_idx
ON search_documents (kind, (metadata->>'state'), updated_at DESC)
WHERE kind IN ('issue', 'pull_request');

CREATE INDEX IF NOT EXISTS repository_permissions_user_repository_idx
ON repository_permissions (user_id, repository_id);

CREATE INDEX IF NOT EXISTS search_index_events_repository_status_created_idx
ON search_index_events (repository_id, status, created_at DESC)
WHERE repository_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS search_index_events_created_idx
ON search_index_events (created_at DESC);

CREATE INDEX IF NOT EXISTS issue_cross_references_target_source_idx
ON issue_cross_references (target_issue_id, source_issue_id);
