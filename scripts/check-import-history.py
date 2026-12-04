"""Review reachable Git history for potentially sensitive artifact filenames.

This reports paths only as aggregate counts. No blobs are read, no credentials
are printed and no history is changed. A finding requires a separate private
review; the check intentionally fails rather than suppressing historical risks.
"""
from pathlib import PurePosixPath
import subprocess
import sys
from pathlib import Path
import runpy

_guard = runpy.run_path(str(Path(__file__).with_name('check-import-artifacts.py')))
sensitive_name, ROOT = _guard['sensitive_name'], _guard['ROOT']


def main():
    # A shallow checkout would incorrectly report a clean history.
    shallow = subprocess.check_output(
        ["git", "rev-parse", "--is-shallow-repository"], cwd=ROOT, text=True
    ).strip()
    if shallow != "false":
        print("History review requires a complete checkout.")
        return 1
    raw = subprocess.check_output(
        ["git", "log", "HEAD", "--full-history", "--format=", "--name-only",
         "--no-renames", "-z", "--"], cwd=ROOT
    )
    paths = {path.strip("\n") for path in raw.decode("utf-8").split("\x00") if path.strip("\n")}
    sensitive = {path for path in paths if sensitive_name(PurePosixPath(path).name)}
    print(f"Historical unique paths reviewed: {len(paths)}")
    print(f"Historical potentially sensitive paths: {len(sensitive)}")
    if sensitive:
        print("Private review of historical artifacts required; no file contents inspected.")
    return int(bool(sensitive))


if __name__ == "__main__":
    sys.exit(main())
