-- Add indexes for faster queries
ALTER TABLE users ADD INDEX idx_email (email);
ALTER TABLE users ADD INDEX idx_created_at (createdAt);
ALTER TABLE posts ADD INDEX idx_author_published (authorId, published);
ALTER TABLE pages ADD INDEX idx_slug (slug);
ALTER TABLE webhooks ADD INDEX idx_service_received (service, receivedAt);

-- Analyze tables
ANALYZE TABLE users;
ANALYZE TABLE posts;
ANALYZE TABLE pages;
ANALYZE TABLE webhooks;