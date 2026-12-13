-- Existing revisions remain private. A publication pins exactly one
-- owner revision, or a built-in sample with no corresponding user.
CREATE TABLE publications (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT,
  revision INTEGER NOT NULL,
  published_at TEXT NOT NULL,
  sample TEXT,
  FOREIGN KEY (owner_id, id, revision) REFERENCES revisions(owner_id, id, revision),
  CHECK ((owner_id IS NOT NULL AND sample IS NULL) OR
         (owner_id IS NULL AND sample IS NOT NULL AND json_valid(sample)))
);
CREATE INDEX publications_order ON publications(published_at DESC, id);
CREATE TABLE hearts (
  project_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (project_id, user_id)
) WITHOUT ROWID;

-- Crosscut interpretation of Ana White's 1x12 Cubby Bench (source linked in viewer).
INSERT INTO publications(id,revision,published_at,sample)
VALUES ('cubby-bench',1,'2026-12-13T16:23:00.000Z','{"title":"Cubby bench · 36 in","unit":"in","parts":[{"id":"S1","name":"Left side","kind":"board","material":"Pine","orientation":"yzx","length":21,"width":11.25,"thickness":0.75,"x":0,"y":0,"z":0},{"id":"A1","name":"Bottom shelf","kind":"board","material":"Pine","orientation":"xzy","length":34.5,"width":11.25,"thickness":0.75,"x":0.75,"y":2.5,"z":0,"anchors":{"x":{"target":"S1","from":0,"to":1,"offset":0},"y":{"target":"S1","from":0,"to":0,"offset":2.5},"z":{"target":"S1","from":0,"to":0,"offset":0}}},{"id":"S2","name":"Right side","kind":"board","material":"Pine","orientation":"yzx","length":21,"width":11.25,"thickness":0.75,"x":35.25,"y":0,"z":0,"anchors":{"x":{"target":"A1","from":0,"to":1,"offset":0},"y":{"target":"S1","from":0,"to":0,"offset":0},"z":{"target":"S1","from":0,"to":0,"offset":0}}},{"id":"F1","name":"Front kick","kind":"board","material":"Pine","orientation":"xyz","length":34.5,"width":2.5,"thickness":0.75,"x":0.75,"y":0,"z":10.5,"anchors":{"x":{"target":"A1","from":0,"to":0,"offset":0},"y":{"target":"A1","from":1,"to":0,"offset":0},"z":{"target":"A1","from":1,"to":1,"offset":0}}},{"id":"D1","name":"Left divider","kind":"board","material":"Pine","orientation":"yzx","length":11,"width":11.25,"thickness":0.75,"x":11.75,"y":3.25,"z":0,"anchors":{"x":{"target":"A1","from":0,"to":0,"offset":11},"y":{"target":"A1","from":0,"to":1,"offset":0},"z":{"target":"A1","from":0,"to":0,"offset":0}}},{"id":"D2","name":"Right divider","kind":"board","material":"Pine","orientation":"yzx","length":11,"width":11.25,"thickness":0.75,"x":23.5,"y":3.25,"z":0,"anchors":{"x":{"target":"D1","from":0,"to":1,"offset":11},"y":{"target":"A1","from":0,"to":1,"offset":0},"z":{"target":"A1","from":0,"to":0,"offset":0}}},{"id":"A2","name":"Middle shelf","kind":"board","material":"Pine","orientation":"xzy","length":34.5,"width":11.25,"thickness":0.75,"x":0.75,"y":14.25,"z":0,"anchors":{"x":{"target":"A1","from":0,"to":0,"offset":0},"y":{"target":"D1","from":0,"to":1,"offset":0},"z":{"target":"A1","from":0,"to":0,"offset":0}}},{"id":"U1","name":"Upper left","kind":"board","material":"Pine","orientation":"yzx","length":2.75,"width":11.25,"thickness":0.75,"x":11.75,"y":15,"z":0,"anchors":{"x":{"target":"D1","from":0,"to":0,"offset":0},"y":{"target":"A2","from":0,"to":1,"offset":0},"z":{"target":"A2","from":0,"to":0,"offset":0}}},{"id":"U2","name":"Upper right","kind":"board","material":"Pine","orientation":"yzx","length":2.75,"width":11.25,"thickness":0.75,"x":23.5,"y":15,"z":0,"anchors":{"x":{"target":"D2","from":0,"to":0,"offset":0},"y":{"target":"A2","from":0,"to":1,"offset":0},"z":{"target":"A2","from":0,"to":0,"offset":0}}},{"id":"A3","name":"Seat","kind":"board","material":"Pine","orientation":"xzy","length":34.5,"width":11.25,"thickness":0.75,"x":0.75,"y":17.75,"z":0,"anchors":{"x":{"target":"A1","from":0,"to":0,"offset":0},"y":{"target":"U1","from":0,"to":1,"offset":0},"z":{"target":"A1","from":0,"to":0,"offset":0}}},{"id":"F2","name":"Rear rail","kind":"board","material":"Pine","orientation":"xyz","length":34.5,"width":2.5,"thickness":0.75,"x":0.75,"y":18.5,"z":0,"anchors":{"x":{"target":"A3","from":0,"to":0,"offset":0},"y":{"target":"A3","from":0,"to":1,"offset":0},"z":{"target":"A3","from":0,"to":0,"offset":0}}}]}');
