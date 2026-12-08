-- Attachments are scanned for malware before anyone may download them (ADR-0016). A confirmed file is "scanning" until the scan answers:
-- "clean" (may be downloaded), "blocked" (malware found) or "scan_failed" (no answer within a minute of the confirm, or the scan itself failed; a late
-- answer still replaces it). The old "ready" means the same as "clean": those files were stored before scanning existed. confirmed_at is when the
-- file moved to "scanning", so the minute is counted from there.
ALTER TABLE attachments DROP CONSTRAINT attachments_status_check;
UPDATE attachments SET status = 'clean' WHERE status = 'ready';
ALTER TABLE attachments ADD COLUMN scanned_at timestamptz,
  ADD COLUMN confirmed_at timestamptz,
  ADD CONSTRAINT attachments_status_check CHECK (status IN ('pending','scanning','clean','blocked','scan_failed'));
