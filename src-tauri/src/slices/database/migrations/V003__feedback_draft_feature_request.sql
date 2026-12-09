-- Feature-request fields on local feedback drafts (Feature #143 / Task #175).
-- Additive only: existing bug drafts keep working with kind DEFAULT 'bug'.

ALTER TABLE feedback_drafts ADD COLUMN kind TEXT NOT NULL DEFAULT 'bug';
ALTER TABLE feedback_drafts ADD COLUMN title TEXT;
ALTER TABLE feedback_drafts ADD COLUMN description TEXT;

CREATE INDEX IF NOT EXISTS idx_feedback_drafts_kind
  ON feedback_drafts (kind);