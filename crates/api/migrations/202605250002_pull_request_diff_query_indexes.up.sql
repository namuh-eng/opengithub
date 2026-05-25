CREATE INDEX IF NOT EXISTS pull_request_review_comments_visible_file_line_idx
ON pull_request_review_comments (pull_request_file_id, new_line, old_line, author_user_id)
WHERE state IN ('published', 'pending');

CREATE INDEX IF NOT EXISTS pull_request_review_comments_published_file_line_idx
ON pull_request_review_comments (pull_request_file_id, new_line, old_line)
WHERE state = 'published';
