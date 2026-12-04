"""Build the legacy import source package from the current tracked source files.

Only the four explicitly listed source files are included; never include generated
exports, credentials, database backups, or environment files.
"""
import argparse
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
FILES = (
    "Mandob_Neon_Import_Instructions.md",
    "mandob_neon_legacy_import.py",
    "mandob_neon_preflight.sql",
    "mandob_neon_verify.sql",
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=ROOT / "Mandob_Neon_Import_Package.zip")
    args = parser.parse_args()
    with zipfile.ZipFile(args.output, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name in FILES:
            member = zipfile.ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
            member.compress_type = zipfile.ZIP_DEFLATED
            member.external_attr = 0o100644 << 16
            archive.writestr(member, (ROOT / name).read_bytes())


if __name__ == "__main__":
    main()
