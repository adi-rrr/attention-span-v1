-- Post images: a failed lookup is retried instead of being final. Each
-- attempt that finds nothing adds one; fillMedia tries again after 1 minute,
-- then 10 minutes, and gives up after 3 attempts.
ALTER TABLE saves ADD COLUMN IF NOT EXISTS media_attempts int NOT NULL DEFAULT 0;
