-- Attachments are scanned for malware before anyone may download them (ADR-0016). A confirmed file is "scanning" until the scan answers:
-- "clean" (may be downloaded), "blocked" (malware found) or "scan_failed" (no answer in time, or the scan itself failed). The old "ready" means
-- the same as "clean": those files were stored before scanning existed.
ALTER TABLE attachments DROP CONSTRAINT attachments_status_check;
UPDATE attachments SET status = 'clean' WHERE status = 'ready';
ALTER TABLE attachments ADD COLUMN scanned_at timestamptz,
  ADD CONSTRAINT attachments_status_check CHECK (status IN ('pending','scanning','clean','blocked','scan_failed'));
