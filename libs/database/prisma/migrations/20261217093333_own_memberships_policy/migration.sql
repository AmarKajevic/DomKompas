-- Ko je osoba za koju radi trenutna transakcija (ili NULL).
-- Parnjak funkciji app_tenant_id() iz init migracije.
CREATE FUNCTION app_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

-- Druga politika na memberships. Politike se spajaju sa ILI:
-- red je vidljiv ako je iz trenutnog doma ILI ako je članstvo same osobe.
-- Samo SELECT: tuđa članstva se ne vide, a svoja u drugom domu se ne mogu menjati.
CREATE POLICY own_memberships ON memberships
  FOR SELECT
  USING (user_id = app_user_id());