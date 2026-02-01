-- Ownership
ALTER DATABASE globekitchen OWNER TO gkapp;
ALTER SCHEMA public OWNER TO gkapp;

-- Schema privileges
GRANT ALL ON SCHEMA public TO gkapp;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
GRANT ALL ON TABLES TO gkapp;

-- Database privileges
GRANT ALL PRIVILEGES ON DATABASE globekitchen TO gkapp;
