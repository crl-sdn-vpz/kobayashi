"""pytest plugin: writes one JSON line per test to the file in KOBAYASHI_REPORT.

A test named test_r2_rejects_bad_urls is reported as "R2: rejects bad urls", the label the server
checks; failures to collect a file (an import or syntax error) are reported as build errors.
"""

import json
import os
import re

import pytest

LABEL = re.compile(r"^test_r(\d+)_(.+)$")
MAX_ERROR = 1500
_report = open(os.environ["KOBAYASHI_REPORT"], "a", encoding="utf-8")  # noqa: SIM115


def _write(entry: dict) -> None:
    _report.write(json.dumps(entry) + "\n")
    _report.flush()


def _file(path: str) -> str:
    return path[:-3] if path.endswith(".py") else path


def _name(function: str) -> str:
    base, _, params = function.partition("[")
    match = LABEL.match(base)
    name = f"R{match[1]}: {match[2].replace('_', ' ')}" if match else base
    return f"{name} [{params}" if params else name


def pytest_collectreport(report: pytest.CollectReport) -> None:
    if report.failed:
        _write({"kind": "error", "file": report.nodeid, "text": report.longreprtext[-MAX_ERROR:]})


def pytest_runtest_logreport(report: pytest.TestReport) -> None:
    # One entry per test: its call, or the setup or teardown that failed or skipped it.
    if report.when != "call" and report.passed:
        return
    path, _, function = report.nodeid.partition("::")
    entry = {
        "kind": "test",
        "name": _name(function),
        "file": _file(path),
        "passed": report.passed,
        "ms": round(report.duration * 1000),
    }
    if report.failed:
        entry["error"] = report.longreprtext[-MAX_ERROR:]
    elif report.skipped:
        entry["passed"] = False
        entry["error"] = "skipped"
    _write(entry)
