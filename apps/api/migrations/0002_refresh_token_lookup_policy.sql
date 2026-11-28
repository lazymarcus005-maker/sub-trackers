DROP POLICY IF EXISTS workspace_isolation ON refresh_tokens;
CREATE POLICY workspace_isolation ON refresh_tokens
  USING (
    workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid
    OR token_hash = current_setting('app.refresh_token_hash', true)
  )
  WITH CHECK (workspace_id = nullif(current_setting('app.workspace_id', true), '')::uuid);
