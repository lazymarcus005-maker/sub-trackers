DROP POLICY IF EXISTS workspace_isolation ON workspaces;
CREATE POLICY workspace_isolation ON workspaces
  USING (
    id = nullif(current_setting('app.workspace_id', true), '')::uuid
    OR owner_user_id = nullif(current_setting('app.user_id', true), '')::uuid
  )
  WITH CHECK (id = nullif(current_setting('app.workspace_id', true), '')::uuid);
