"""Copies sections of manual-test-checklist.md into Lira-manual-test-cases.xlsx as test cases.

Run from the repository root, with the workbook closed in Excel:

    python docs/04-quality/sync-manual-cases.py A25 A26

Each "- [ ] step. Expect: result." line of a section becomes one row (ID A25-01, A25-02 ...), marked "Not run".
A section that is already in the workbook is skipped, so running it again is safe. Rows that are already there,
including the results a tester recorded, are never changed. Needs Python with openpyxl (pip install -r docs/04-quality/requirements.txt).

    python docs/04-quality/sync-manual-cases.py --refresh A62

With --refresh, a section that is already there is brought up to date instead: rows still marked "Not run" take the
current wording of their step, and steps added to the checklist since are appended as new rows. A row with a recorded
result keeps its wording, so the result still describes what was tested.
"""
import re
import sys
from copy import copy
from pathlib import Path

import openpyxl
from openpyxl.formatting.formatting import ConditionalFormattingList
from openpyxl.worksheet.cell_range import MultiCellRange

MD = Path('docs/04-quality/manual-test-checklist.md')
XLSX = 'docs/04-quality/Lira-manual-test-cases.xlsx'
THEMES = 'Dark + Sorrel + Fawn'
HALF_CIRCLE = '◐'  # marks a section to test in all three themes


def say(*parts):
    sys.stdout.write(' '.join(str(p) for p in parts) + '\n')


def section(md, sid):
    """The title of a section, whether it is tested in every theme, and its (step, expected) pairs."""
    m = re.search(rf'^### {re.escape(sid)}\. (.+)$', md, re.M)
    if not m:
        raise SystemExit(f'no section {sid} in the checklist')
    themed = HALF_CIRCLE in m.group(1)
    title = re.sub(r'\s*\(\d+ \w+ \d{4}\)', '', m.group(1).replace(HALF_CIRCLE, '')).strip()
    body = md[m.end():]
    end = re.search(r'^(###? |---)', body, re.M)
    body = body[:end.start()] if end else body
    cases = []
    for line in re.findall(r'^- \[ \] (.+)$', body, re.M):
        step, _, expected = line.replace('**', '').replace('`', '').partition(' Expect: ')
        cases.append((step.strip(), expected.strip().rstrip('.') or 'Works as described in the step; no red errors in the console'))
    return title, themed, cases


def style(dst, src):
    dst.font, dst.border, dst.fill, dst.alignment, dst.number_format = copy(src.font), copy(src.border), copy(src.fill), copy(src.alignment), src.number_format


def add_rows(ws, sid, sec, first):
    """Appends one row per case of `sec` (title, themed, cases), numbered from `first`, styled like the last row."""
    title, themed, cases = sec
    template = ws[ws.max_row]
    for i, (step, expected) in enumerate(cases, first):
        row = ws.max_row + 1
        for col, value in enumerate([f'{sid}-{i:02d}', title, step, expected, THEMES if themed else None, 'Not run', None, None, None], 1):
            style(ws.cell(row=row, column=col, value=value), template[col - 1])


def refresh(ws, sid, sec):
    """Brings an existing section up to date: new wording for rows not yet run, and new steps as new rows. Returns how many rows changed."""
    title, themed, cases = sec
    rows = {str(r[0].value): r for r in ws.iter_rows(min_row=2) if r[0].value and str(r[0].value).split('-')[0] == sid}
    changed = 0
    for i, (step, expected) in enumerate(cases, 1):
        r = rows.get(f'{sid}-{i:02d}')
        if r is None:
            continue
        if r[5].value == 'Not run' and (r[2].value, r[3].value) != (step, expected):
            r[1].value, r[2].value, r[3].value = title, step, expected
            changed += 1
    missing = len(cases) - len(rows)
    if missing > 0:
        add_rows(ws, sid, (title, themed, cases[len(rows):]), len(rows) + 1)
        changed += missing
    return changed


def add_summary_line(summary, title):
    """One more line in the per-screen table of the Summary sheet, with its formulas pointing at the new line."""
    last = summary.max_row
    for col in range(1, summary.max_column + 1):
        src, dst = summary.cell(row=last, column=col), summary.cell(row=last + 1, column=col)
        dst.value = title if col == 1 else (src.value.replace(f'A{last}', f'A{last + 1}') if isinstance(src.value, str) else src.value)
        style(dst, src)


def widen_ranges(ws, summary, old, new):
    """The status dropdown, its colours, the filter and the counting formulas must cover the new rows."""
    for dv in ws.data_validations.dataValidation:
        dv.sqref = MultiCellRange(str(dv.sqref).replace(old, new))
    rules = ConditionalFormattingList()
    for cf in ws.conditional_formatting:
        for rule in cf.rules:
            rules.add(str(cf.sqref).replace(old, new), rule)
    ws.conditional_formatting = rules
    if ws.auto_filter.ref:
        ws.auto_filter.ref = ws.auto_filter.ref.replace(old, new)
    for row in summary.iter_rows():
        for cell in row:
            if isinstance(cell.value, str) and '$' + old in cell.value:
                cell.value = cell.value.replace('$' + old, '$' + new)


def main(ids, refreshing=False):
    md = MD.read_text(encoding='utf-8')
    wb = openpyxl.load_workbook(XLSX)
    ws, summary = wb['Test cases'], wb['Summary']
    first_last = ws.max_row
    have = {str(c.value).split('-')[0] for c in ws['A'][1:] if c.value}

    touched = 0
    for sid in ids:
        if sid in have and refreshing:
            n = refresh(ws, sid, section(md, sid))
            touched += n
            say(sid, 'refreshed,', n, 'rows changed or added')
        elif sid in have:
            say(sid, 'is already in the workbook')
        else:
            sec = section(md, sid)
            add_rows(ws, sid, sec, 1)
            add_summary_line(summary, sec[0])
            say(sid, sec[0], len(sec[2]), 'cases')

    last = ws.max_row
    if last != first_last:
        widen_ranges(ws, summary, str(first_last), str(last))
    if touched or last != first_last:
        wb.save(XLSX)
    say('rows', first_last, '->', last)


if __name__ == '__main__':
    args = sys.argv[1:]
    refreshing = '--refresh' in args
    ids = [a for a in args if a != '--refresh']
    if not ids:
        raise SystemExit(__doc__)
    main(ids, refreshing)
