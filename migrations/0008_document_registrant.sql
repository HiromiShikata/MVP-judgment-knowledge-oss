ALTER TABLE document ADD COLUMN registered_by_user_id TEXT;
ALTER TABLE document ADD COLUMN registered_by_superadmin INTEGER NOT NULL DEFAULT 0;
