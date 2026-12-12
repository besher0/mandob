# Maintenance verification

Original maintenance branch: `refactor/security-hardening`, subsequently merged into `main` with owner approval. Subsequent work targets `main`; production deployment, production database changes, major dependency upgrades and history rewriting still require separate approval.

## Verified baseline and improvements

- Backend and frontend unit/integration suites, frontend production build, and the four-role browser checks passed on commit `f23112c`.
- Frontend npm audit: zero affected packages.
- Backend npm audit: five affected packages (three high, two moderate), down from six before the Effect patch.
- Prisma is pinned at 6.19.3 and its Effect 3.x dependency is overridden to 3.22.1. Revisit and remove the override when upgrading to a supported Prisma release that includes a patched dependency.
- Legacy import source archive is generated with `python3 scripts/build-import-package.py`; CI checks tracked sensitive artifact filenames and exact archive/source consistency. A separate read-only CI job checks potentially sensitive filenames in reachable Git history using a complete checkout, reports counts only, and fails if such paths exist. Neither check is a full content-based secret scan; other branches and inaccessible/deleted refs are not certified.

## Outstanding security work requiring a separate compatibility review

| Advisory | Affected packages | Reported fix |
| --- | --- | --- |
| [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) | deepmerge-ts, @prisma/config, prisma | npm audit suggests Prisma 7.10.1 (major upgrade). |
| [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) | uuid, exceljs | npm audit suggests downgrading ExcelJS to 3.4.0 (major change). Assess a maintained replacement or supported dependency fix instead. |

These are five affected package entries across two underlying advisories, not five independently demonstrated exploitable vulnerabilities in Mandob. Do not force npm audit fixes, suppress audit failures, or apply major transitive overrides without compatibility testing and explicit scope approval. Production reachability, actual resource consumption, repository history and deployment-specific controls are not certified by these tests.

Prisma 7 migration should be evaluated on another branch with isolated PostgreSQL, compatibility checks for the CommonJS application and CLI, and complete migrations/tenant-isolation tests. An ExcelJS replacement or UUID upgrade must preserve spreadsheet import/export behavior, validation, and size limits. No production changes should occur during evaluation.

## Merged-main verification

Commit e227957 passed 92 backend tests, 149 frontend tests, frontend build, legacy visual checks, backup/recovery, frontend dependency audit and the tracked-artifact guard. The backend dependency audit and history review remain failing; these checks have not been disabled. See GitHub Actions run 48973083129. The score is not a security certification.
