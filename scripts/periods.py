"""Periods used by every number of the portal (2026-12-30: one place for them, imported by the data job and the builders).

Calendar month = day 1 to the month end. Working days = every day except Fridays.
Sales month M = merchants new or back from the 25th of M-1 to the 24th of M, counted from the 25th of M-1 to the last day of M.
"""
import datetime


def new_window(asof_d):
    """New-merchant window of the reporting month M: from the 25th of M-1 up to (not including) the 25th of M.
    Example: November -> 25 Oct to 24 Nov. Returns (previous window start, this window start, this window end)."""
    def d25(y, m):
        while m < 1: y, m = y - 1, m + 12
        return datetime.date(y, m, 25)
    y, m = asof_d.year, asof_d.month
    return d25(y, m - 2), d25(y, m - 1), d25(y, m)

def sales_window(asof_d):
    """Sales month M (sales views, rule from 1 Dec 2026). A merchant belongs to M when its first pickup (new) or its return (reactivation)
    falls from the 25th of M-1 up to (not including) the 25th of M; its numbers count from the 25th of M-1 to the LAST DAY of M
    (sales_month_end). The CURRENT sales month is the one whose 25th-to-24th window holds the as-of day, so from the 25th on it is the next
    calendar month (30 Nov -> December: new from 25 Nov to 24 Dec, counted 25 Nov to 31 Dec). The month before (November: new 25 Oct - 24 Nov,
    counted to 30 Nov) is then shown as a past sales month. Returns (previous cohort start, this cohort start, this cohort end exclusive)."""
    nxt = asof_d.replace(day=28) + datetime.timedelta(days=4)      # a day in the next calendar month
    return new_window(nxt.replace(day=1)) if asof_d.day >= 25 else new_window(asof_d)

def sales_month_end(cohort_end):
    """Last day a sales month counts pickups: the last day of the calendar month its cohort ends in (cohort_end = the 25th, exclusive)."""
    d = cohort_end - datetime.timedelta(days=1)
    return (d.replace(day=28) + datetime.timedelta(days=4)).replace(day=1) - datetime.timedelta(days=1)

def working_days(d0, d1):
    """Working days from d0 to d1, both included (Fridays excluded)."""
    return sum(1 for i in range((d1 - d0).days + 1) if (d0 + datetime.timedelta(days=i)).weekday() != 4)


def same_days(asof_d):
    """The same days of last month: day 1 to the same day number, cut at last month's end when it is shorter (31 Dec -> 1-30 Nov).
    Returns (first day, last day) of last month's window."""
    cur0 = asof_d.replace(day=1); prev_end = cur0 - datetime.timedelta(days=1); prev0 = prev_end.replace(day=1)
    return prev0, prev0 + datetime.timedelta(days=min(asof_d.day, prev_end.day) - 1)
