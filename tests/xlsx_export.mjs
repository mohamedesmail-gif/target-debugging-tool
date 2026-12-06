// Excel export (src/head.jsx, xlsxBytes): every download of the portal is an .xlsx file (rule from 6 Dec 2026).
// Builds a small workbook with the portal's own writer and reads it back with Python's openpyxl (a real Excel reader):
// header in bold and frozen, numbers stay numbers, business IDs and Arabic text stay text, empty cells stay empty, special characters survive.
// Run: node tests/xlsx_export.mjs   (needs python3 with openpyxl)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const src = fs.readFileSync(new URL('../src/head.jsx', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('// ---- Excel export'), src.indexOf('function downloadXlsx('));
const { xlsxBytes } = new Function(block + '; return { xlsxBytes };')();
const head = ['Merchant', 'Business ID', 'Pickups', 'GR %', 'Note'];
const body = [['Trend Hub', 'ImbeR25m9', 65766, 12.5, 'a & b < c > "d"'], ['متجر', '00123', 0, -3.2, null], ['Third', '-6VTpNx_V', 1234567, null, 'line\u0007bell']];
const f = path.join(os.tmpdir(), 'portal_export_test.xlsx');
fs.writeFileSync(f, xlsxBytes(head, body, 'Daily analysis'));
const py = `
import json, sys, openpyxl
wb = openpyxl.load_workbook(sys.argv[1]); ws = wb.active
rows = [[c.value for c in r] for r in ws.iter_rows()]
print(json.dumps({"title": ws.title, "rows": rows, "bold": ws["A1"].font.b, "freeze": ws.freeze_panes, "filter": ws.auto_filter.ref}))`;
const out = JSON.parse(execFileSync('python3', ['-c', py, f]).toString());
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x && !ok ? '  -> ' + x : '')); };
check('opens in an Excel reader, one sheet named "Daily analysis"', out.title === 'Daily analysis');
check('header row in bold, frozen, with a filter', out.bold === true && out.freeze === 'A2' && out.filter === 'A1:E4', JSON.stringify([out.bold, out.freeze, out.filter]));
check('header and every value read back as written', JSON.stringify(out.rows[0]) === JSON.stringify(head) && out.rows[1][0] === 'Trend Hub' && out.rows[1][4] === 'a & b < c > "d"', JSON.stringify(out.rows[1]));
check('numbers stay numbers (65766, 12.5, -3.2, 0)', out.rows[1][2] === 65766 && out.rows[1][3] === 12.5 && out.rows[2][3] === -3.2 && out.rows[2][2] === 0, JSON.stringify(out.rows));
check('IDs stay text, leading zeros kept ("00123", "-6VTpNx_V"), Arabic kept', out.rows[2][1] === '00123' && out.rows[3][1] === '-6VTpNx_V' && out.rows[2][0] === 'متجر');
check('empty values stay empty; control characters are removed', out.rows[2][4] === null && out.rows[3][3] === null && out.rows[3][4] === 'linebell', JSON.stringify(out.rows[3]));
console.log('xlsx export: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
