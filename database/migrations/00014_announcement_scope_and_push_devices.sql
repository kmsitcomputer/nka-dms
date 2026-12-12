-- +goose Up
ALTER TABLE announcements ADD COLUMN branch_id UUID REFERENCES branches(id);
CREATE INDEX idx_announcements_scope ON announcements(branch_id, published_at DESC);

ALTER TABLE device_push_tokens DROP CONSTRAINT device_push_tokens_user_id_platform_key;
ALTER TABLE device_push_tokens ADD CONSTRAINT device_push_tokens_user_platform_token_key UNIQUE(user_id, platform, token);
CREATE INDEX idx_device_push_tokens_user ON device_push_tokens(user_id, platform);

-- +goose Down
DROP INDEX IF EXISTS idx_device_push_tokens_user;
ALTER TABLE device_push_tokens DROP CONSTRAINT IF EXISTS device_push_tokens_user_platform_token_key;
ALTER TABLE device_push_tokens ADD CONSTRAINT device_push_tokens_user_id_platform_key UNIQUE(user_id, platform);
DROP INDEX IF EXISTS idx_announcements_scope;
ALTER TABLE announcements DROP COLUMN IF EXISTS branch_id;
