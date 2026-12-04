"""Reject tracked legacy import exports and unexpected members in the import ZIP.

This is a narrow repository hygiene check, not a general-purpose secret scanner.
Never print file contents, credentials, or personal records.
"""
from pathlib import Path, PurePosixPath
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / "Mandob_Neon_Import_Package.zip"
ALLOWED = {
    "mandob_neon_legacy_import.py",
    "mandob_neon_preflight.sql",
    "mandob_neon_verify.sql",
    "Mandob_Neon_Import_Instructions.md",
}
SENSITIVE_EXPORTS = {
    "mandob_neon_import.sql",
    "mandob_neon_import_archive.sql",
    "mandob_neon_import.report.json",
}


def sensitive_name(name):
    name = name.lower()
    return (
        name in SENSITIVE_EXPORTS
        or name.endswith((".credentials.csv", ".db", ".sqlite", ".sqlite3", ".db-wal", ".db-shm", ".sqlite-wal", ".sqlite-shm"))
        or (name.startswith(".env") and name != ".env.example")
    )


def main():
    tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT)
    paths = tracked.decode("utf-8").split("\x00")
    sensitive_count = sum(sensitive_name(PurePosixPath(path).name) for path in paths if path)
    print(f"Tracked sensitive artifact filenames: {sensitive_count}")
    failures = sensitive_count
    if ARCHIVE.exists():
        with zipfile.ZipFile(ARCHIVE) as archive:
            members = archive.infolist()
            if len(members) > 16 or sum(m.file_size for m in members) > 1024 * 1024:
                print("Import archive exceeds expected source-package size.")
                return 1
            names = set()
            unexpected = 0
            mismatches = 0
            for member in members:
                if member.is_dir():
                    continue
                name = member.filename
                if name not in ALLOWED or name in names or member.flag_bits & 1:
                    unexpected += 1
                    continue
                names.add(name)
                local = ROOT / name
                if not local.is_file() or archive.read(member) != local.read_bytes():
                    mismatches += 1
            print(f"Import archive source members: {len(names)}")
            print(f"Import archive unexpected or duplicate members: {unexpected}")
            print(f"Import archive source members differing from current tracked files: {mismatches}")
            missing = len(ALLOWED - names)
            print(f"Import archive missing source members: {missing}")
            failures += unexpected + mismatches + missing
    return int(bool(failures))


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, UnicodeError, zipfile.BadZipFile, RuntimeError) as exc:
        print(f"Import artifact check could not complete: {type(exc).__name__}")
        sys.exit(1)
