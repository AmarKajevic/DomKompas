-- Izvršava se SAMO pri prvom pokretanju kontejnera (nad praznim volumenom).
-- Lozinke su samo za lokalni razvoj. Na stagingu i produkciji se prave ručno, sa jakim lozinkama.

-- Vlasnik šeme: migracije. CREATEDB zbog "shadow" baze koju pravi `prisma migrate dev`.
CREATE ROLE app_owner LOGIN CREATEDB PASSWORD 'owner_dev';

-- Aplikacija: samo redovi, bez zaobilaženja RLS-a.
CREATE ROLE app_user LOGIN NOBYPASSRLS PASSWORD 'user_dev';

ALTER DATABASE domkompas OWNER TO app_owner;
\c domkompas
ALTER SCHEMA public OWNER TO app_owner;

-- app_user sme da "uđe" u šemu, ali ne i da pravi tabele u njoj.
GRANT USAGE ON SCHEMA public TO app_user;

-- Sve što app_owner ubuduće napravi (tabele, sekvence, funkcije)
-- automatski dobija prava za app_user. Bez ovoga bi posle svake migracije
-- morao ručno da daješ GRANT za svaku novu tabelu.
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_user;
ALTER DEFAULT PRIVILEGES FOR ROLE app_owner IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO app_user;
