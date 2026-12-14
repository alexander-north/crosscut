-- Count retained UTF-8 document bytes, including history. Backfill without
-- pruning existing projects. Check and increment in the same write transaction.
CREATE TABLE owner_usage (
  owner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  projects INTEGER NOT NULL,
  saves INTEGER NOT NULL,
  bytes INTEGER NOT NULL
) WITHOUT ROWID;

INSERT INTO owner_usage
SELECT owner_id, COUNT(DISTINCT id), COUNT(*), SUM(length(CAST(document AS BLOB)))
FROM revisions GROUP BY owner_id;

CREATE TRIGGER track_save AFTER INSERT ON revisions BEGIN
  INSERT INTO owner_usage (owner_id, projects, saves, bytes)
  VALUES (NEW.owner_id, NEW.revision = 1, 1, length(CAST(NEW.document AS BLOB)))
  ON CONFLICT(owner_id) DO UPDATE SET
    projects = projects + excluded.projects,
    saves = saves + 1,
    bytes = bytes + excluded.bytes;
  SELECT RAISE(ABORT, 'crosscut_storage_limit') FROM owner_usage
  WHERE owner_id = NEW.owner_id
    AND ((NEW.revision = 1 AND projects > 100) OR saves > 2000 OR bytes > 26214400);
END;

CREATE TRIGGER release_save AFTER DELETE ON revisions BEGIN
  UPDATE owner_usage SET projects = projects - (OLD.revision = 1),
    saves = saves - 1, bytes = bytes - length(CAST(OLD.document AS BLOB))
  WHERE owner_id = OLD.owner_id;
END;
