-- A ticket's assignee is a person, not a typed name: the server can then check that the person may be given tickets of the space,
-- and a rename or a removal follows through. The composite key ties the person to the ticket's own organisation, so another
-- organisation's user can never be named. When a member leaves, only assignee_id is cleared (org_id is NOT NULL and stays).
ALTER TABLE tickets ADD COLUMN assignee_id uuid,
  ADD CONSTRAINT tickets_assignee_member FOREIGN KEY (org_id, assignee_id) REFERENCES memberships (org_id, user_id) ON DELETE SET NULL (assignee_id);
CREATE INDEX tickets_assignee ON tickets (org_id, assignee_id);

-- Old tickets carry a name. It becomes the id only where it names exactly one member of that organisation; a name shared by two
-- members, or by nobody, is not guessed: the ticket keeps the old name (assignee, now only for display) and has no id until someone assigns it.
UPDATE tickets t SET assignee_id = s.user_id, assignee = NULL
  FROM (SELECT m.org_id, u.name, (array_agg(m.user_id))[1] AS user_id FROM memberships m JOIN users u ON u.id = m.user_id GROUP BY m.org_id, u.name HAVING count(*) = 1) s
 WHERE t.org_id = s.org_id AND t.assignee = s.name;
