ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_auth_isolation ON users;
CREATE POLICY user_auth_isolation ON users
  USING (
    id = nullif(current_setting('app.user_id', true), '')::uuid
    OR email_normalized = current_setting('app.login_email', true)
  )
  WITH CHECK (id = nullif(current_setting('app.user_id', true), '')::uuid);

ALTER TABLE auth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS auth_token_isolation ON auth_tokens;
CREATE POLICY auth_token_isolation ON auth_tokens
  USING (
    user_id = nullif(current_setting('app.user_id', true), '')::uuid
    OR token_hash = current_setting('app.auth_token_hash', true)
  )
  WITH CHECK (user_id = nullif(current_setting('app.user_id', true), '')::uuid);
