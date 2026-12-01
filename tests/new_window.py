"""Unit check of the new-merchant window (25th of last month up to the 25th of this month). Run: python3 tests/new_window.py"""
import datetime, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / 'scripts'))
from build_tracker_data import new_window
D = datetime.date
pw0, nw0, nw1 = new_window(D(2026, 11, 21))
assert (pw0, nw0, nw1) == (D(2026, 9, 25), D(2026, 10, 25), D(2026, 11, 25)), (pw0, nw0, nw1)   # November: 25 Oct up to 25 Nov
assert new_window(D(2026, 1, 10)) == (D(2025, 11, 25), D(2025, 12, 25), D(2026, 1, 25))           # year change
assert new_window(D(2026, 2, 28)) == (D(2025, 12, 25), D(2026, 1, 25), D(2026, 2, 25))
is_new = lambda jd: nw0 <= jd < nw1
assert is_new(D(2026, 10, 25)) and is_new(D(2026, 11, 24)) and not is_new(D(2026, 10, 24)) and not is_new(D(2026, 11, 25))
# sales month (sales views): 25th of last month to the 24th; from the 25th on it is the next month
from build_tracker_data import sales_window, sales_month_info
assert sales_window(D(2026, 11, 24)) == (D(2026, 9, 25), D(2026, 10, 25), D(2026, 11, 25))       # 24 Nov: still November (25 Oct - 24 Nov)
assert sales_window(D(2026, 11, 25)) == (D(2026, 10, 25), D(2026, 11, 25), D(2026, 12, 25))      # 25 Nov: December starts
assert sales_window(D(2026, 12, 27)) == (D(2026, 11, 25), D(2026, 12, 25), D(2027, 1, 25))       # year change: January 2027
_si = sales_month_info(D(2026, 11, 27))
assert (_si['label'], _si['start'], _si['end'], _si['wdElapsed'], _si['wdFull']) == ('December 2026', '2026-11-25', '2026-12-31', 2, 32), _si   # counted 25 Nov to 31 Dec (the end of the sales month): 37 days minus 5 Fridays = 32; elapsed 25 Wed, 26 Thu (27 Fri is not a working day)
assert (_si['prevStart'], _si['prevEnd'], _si['prevLabel']) == ('2026-10-25', '2026-11-24', 'November 2026'), _si
print('new_window: all checks passed')
