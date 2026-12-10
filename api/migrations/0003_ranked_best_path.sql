ALTER TABLE ranked ADD COLUMN best_path TEXT
    CHECK (best_path IN ('light', 'dark'));
