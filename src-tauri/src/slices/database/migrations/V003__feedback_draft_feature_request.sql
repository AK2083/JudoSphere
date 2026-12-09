-- Feature-request fields on local feedback drafts (Feature #143 / Task #175).
-- Additive only: existing bug drafts keep working with kind DEFAULT 'bug'.

ALTER TABLE feedback_drafts ADD COLUMN kind TEXT NOT NULL DEFAULT 'bug';
ALTER TABLE feedback_drafts ADD COLUMN title TEXT;
ALTER TABLE feedback_drafts ADD COLUMN problem TEXT;
ALTER TABLE feedback_drafts ADD COLUMN desired_outcome TEXT;
ALTER TABLE feedback_drafts ADD COLUMN use_case TEXT;
ALTER TABLE feedback_drafts ADD COLUMN workaround TEXT;
ALTER TABLE feedback_drafts ADD COLUMN importance TEXT;

CREATE INDEX IF NOT EXISTS idx_feedback_drafts_kind
  ON feedback_drafts (kind);
