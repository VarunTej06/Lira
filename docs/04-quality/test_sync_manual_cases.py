"""Tests for sync-manual-cases.py, run from the repository root:

    python -m unittest docs/04-quality/test_sync_manual_cases.py -v

Every test works on copies of the checklist and the workbook in a temporary folder with the same relative layout,
so the real files are never written.
"""
import contextlib
import hashlib
import importlib.util
import io
import os
import shutil
import tempfile
import unittest
from pathlib import Path

import openpyxl

HERE = Path(__file__).resolve().parent
REAL_MD = HERE / 'manual-test-checklist.md'
REAL_XLSX = HERE / 'Lira-manual-test-cases.xlsx'
SCRIPT = HERE / 'sync-manual-cases.py'

SECTION = '''
### A99. Sync test section (1 Jan 2026)

- [ ] Open the **first** screen. Expect: it shows `one`.
- [ ] Press the button. Expect: the dialog closes.
'''


def load_script():
    spec = importlib.util.spec_from_file_location('sync_manual_cases', SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def file_hash(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


class SyncManualCasesTest(unittest.TestCase):
    def setUp(self):
        self.real_before = (file_hash(REAL_XLSX), REAL_XLSX.stat().st_mtime_ns, file_hash(REAL_MD))
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        (self.root / 'docs' / '04-quality').mkdir(parents=True)
        self.md = self.root / 'docs' / '04-quality' / 'manual-test-checklist.md'
        self.xlsx = self.root / 'docs' / '04-quality' / 'Lira-manual-test-cases.xlsx'
        shutil.copy(REAL_MD, self.md)
        shutil.copy(REAL_XLSX, self.xlsx)
        self.md.write_text(self.md.read_text(encoding='utf-8').rstrip() + '\n' + SECTION, encoding='utf-8')
        self.script = load_script()
        self.old_cwd = os.getcwd()
        os.chdir(self.root)

    def tearDown(self):
        os.chdir(self.old_cwd)
        self.tmp.cleanup()
        self.assertEqual(self.real_before, (file_hash(REAL_XLSX), REAL_XLSX.stat().st_mtime_ns, file_hash(REAL_MD)),
                         'the real workbook or checklist was changed by a test')

    def run_main(self, *ids, refreshing=False):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.script.main(list(ids), refreshing)
        return out.getvalue()

    def rows(self, sid='A99'):
        ws = openpyxl.load_workbook(self.xlsx)['Test cases']
        return [[c.value for c in r] for r in ws.iter_rows(min_row=2) if r[0].value and str(r[0].value).startswith(sid + '-')]

    def reword(self, old, new):
        self.md.write_text(self.md.read_text(encoding='utf-8').replace(old, new), encoding='utf-8')

    def test_new_section_adds_one_not_run_row_per_step(self):
        before = openpyxl.load_workbook(self.xlsx)['Test cases'].max_row
        out = self.run_main('A99')
        rows = self.rows()
        self.assertEqual([r[0] for r in rows], ['A99-01', 'A99-02'])
        self.assertTrue(all(r[5] == 'Not run' for r in rows))
        self.assertEqual(rows[0][1], 'Sync test section')
        self.assertEqual(rows[0][2], 'Open the first screen.')
        self.assertEqual(rows[0][3], 'it shows one')
        self.assertEqual(rows[0][4], None)
        self.assertEqual(openpyxl.load_workbook(self.xlsx)['Test cases'].max_row, before + 2)
        self.assertIn('A99 Sync test section 2 cases', out)

    def test_running_again_is_a_no_op(self):
        self.run_main('A99')
        saved = file_hash(self.xlsx)
        out = self.run_main('A99')
        self.assertEqual(file_hash(self.xlsx), saved)
        self.assertIn('already in the workbook', out)
        self.assertEqual(len(self.rows()), 2)

    def test_refresh_updates_not_run_rows_and_appends_new_steps(self):
        self.run_main('A99')
        self.reword('Press the button. Expect: the dialog closes.', 'Press the big button. Expect: the dialog closes at once.')
        self.md.write_text(self.md.read_text(encoding='utf-8').rstrip() + '\n- [ ] A third step. Expect: it works.\n', encoding='utf-8')
        out = self.run_main('A99', refreshing=True)
        rows = self.rows()
        self.assertEqual([r[0] for r in rows], ['A99-01', 'A99-02', 'A99-03'])
        self.assertEqual(rows[1][2], 'Press the big button.')
        self.assertEqual(rows[1][3], 'the dialog closes at once')
        self.assertEqual(rows[2][2:4], ['A third step.', 'it works'])
        self.assertEqual(rows[2][5], 'Not run')
        self.assertIn('2 rows changed or added', out)

    def test_refresh_never_changes_a_row_with_a_recorded_result(self):
        self.run_main('A99')
        wb = openpyxl.load_workbook(self.xlsx)
        ws = wb['Test cases']
        for r in ws.iter_rows(min_row=2):
            if r[0].value == 'A99-01':
                r[5].value = 'Pass'
        wb.save(self.xlsx)
        self.reword('Open the **first** screen. Expect: it shows `one`.', 'Open the second screen. Expect: it shows two.')
        self.run_main('A99', refreshing=True)
        first = self.rows()[0]
        self.assertEqual((first[2], first[3], first[5]), ('Open the first screen.', 'it shows one', 'Pass'))

    def test_refresh_with_nothing_new_does_not_write_the_workbook(self):
        self.run_main('A99')
        saved = file_hash(self.xlsx)
        out = self.run_main('A99', refreshing=True)
        self.assertEqual(file_hash(self.xlsx), saved)
        self.assertIn('0 rows changed or added', out)

    def test_unknown_section_exits_with_a_clear_message(self):
        before = file_hash(self.xlsx)
        with self.assertRaises(SystemExit) as caught:
            self.run_main('Z999')
        self.assertEqual(caught.exception.code, 'no section Z999 in the checklist')
        self.assertEqual(file_hash(self.xlsx), before)

    def test_a_step_without_expect_gets_a_default_result(self):
        self.md.write_text(self.md.read_text(encoding='utf-8').rstrip() + '\n- [ ] Just look at it.\n', encoding='utf-8')
        self.run_main('A99')
        self.assertIn('no red errors in the console', self.rows()[2][3])


if __name__ == '__main__':
    unittest.main()
