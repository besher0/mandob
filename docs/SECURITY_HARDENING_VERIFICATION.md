# Maintenance verification

Original maintenance branch: `refactor/security-hardening`, subsequently merged into `main` with owner approval. Subsequent work targets `main`; production deployment, production database changes, major dependency upgrades and history rewriting still require separate approval.

## Verified baseline and improvements

- Backend and frontend unit/integration suites, frontend production build, and the four-role browser checks passed on commit `f23112c`.
- Frontend npm audit: zero affected packages.
- Historical maintenance-branch audit: five affected package entries (three high, two moderate), down from six before the Effect patch. See the latest audit below; advisory database changes can alter results without dependency changes.
- Prisma is pinned at 6.19.3 and its Effect 3.x dependency is overridden to 3.22.1. Revisit and remove the override when upgrading to a supported Prisma release that includes a patched dependency.
- Legacy import source archive is generated with `python3 scripts/build-import-package.py`; CI checks tracked sensitive artifact filenames and exact archive/source consistency. A separate read-only CI job checks potentially sensitive filenames in reachable Git history using a complete checkout, reports counts only, and fails if such paths exist. Neither check is a full content-based secret scan; other branches and inaccessible/deleted refs are not certified.

## Outstanding security work requiring a separate compatibility review

| Advisory | Affected packages | Reported fix |
| --- | --- | --- |
| [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) | deepmerge-ts, @prisma/config, prisma | npm audit suggests Prisma 7.10.1 (major upgrade). |
| [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) | uuid, exceljs | npm audit suggests downgrading ExcelJS to 3.4.0 (major change). Assess a maintained replacement or supported dependency fix instead. |

The historical result counted five affected package entries across two underlying advisories, not five independently demonstrated exploitable vulnerabilities in Mandob. Do not force npm audit fixes, suppress audit failures, or apply major transitive overrides without compatibility testing and explicit scope approval. Production reachability, actual resource consumption, repository history and deployment-specific controls are not certified by these tests.

Prisma 7 migration requires explicit major-upgrade approval, isolated PostgreSQL, compatibility checks for the CommonJS application and CLI, and complete migrations/tenant-isolation tests. An ExcelJS replacement or UUID upgrade must preserve spreadsheet import/export behavior, validation, and size limits. No production changes should occur during evaluation.

## Merged-main verification

Commit e227957 passed 92 backend tests, 149 frontend tests, frontend build, legacy visual checks, backup/recovery, frontend dependency audit and the tracked-artifact guard. The backend dependency audit and history review remain failing; these checks have not been disabled. See GitHub Actions run 48973083129. The score is not a security certification.

## Latest audit and release blockers — 2026-12-12

GitHub Actions run 48974074555 (backend audit job 150631311303) reports **11 affected package entries: five high, six moderate, zero critical**, across four direct advisories. This is not a count of eleven independently exploitable flaws in Mandob.

| Direct advisory | Reported affected range | Review required |
| --- | --- | --- |
| [GHSA-ggr8-5vv4-36mx](https://github.com/advisories/GHSA-ggr8-5vv4-36mx) | deepmerge-ts <8.0.0 | Prisma 7.10.1 compatibility review |
| [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq) | uuid <11.1.1 | Spreadsheet dependency compatibility |
| [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) | glob <=14.0.5 | Spreadsheet/archive dependency compatibility |
| [GHSA-2756-j7rr-9464](https://github.com/advisories/GHSA-2756-j7rr-9464) | unzipper <=0.12.4 | Review archive handling and patched spreadsheet dependency graph |

Affected package entries: @prisma/config, archiver, archiver-utils, deepmerge-ts, exceljs, glob, prisma, rimraf, unzipper, uuid and zip-stream. The current audit suggests a major Prisma upgrade and an ExcelJS downgrade to 1.7.0; neither is authorized or recommended without compatibility review. Do not treat the downgrade suggestion as proof of overall safety. Existing archive-size validation and bounded workbook processing mitigate resource risks but do not remediate dependency advisories. Actual advisory reachability has not been established.

Commit bde7b8b passed 95/95 backend tests, including the three test-database guard checks, and frontend tests/build, backup recovery and frontend audit. The historical review remains a separate release blocker. The subsequent CI hardening commit 9a1b5e9 adds recursive syntax checks, restricted workflow permissions and two regression tests; its complete results must be checked before release.

## Candidate audit update — 2026-12-13

The isolated Prisma 6 candidate (job 151031279675) passed all 99 backend tests and returned zero npm audit findings with the approved patched deepmerge-ts override and previously patched spreadsheet dependencies. Its exact manifest and lockfile are adopted on main; the new combined main run must confirm the result. The older findings above describe historical baselines. Zero reported dependency findings is not a full application security certification; the historical artifact review remains unresolved.
