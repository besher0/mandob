# Dependency upgrade evaluation

Owner approved Prisma 7 and major dependency remediation on main. The active runtime is not changed by this experiment. No production DB connection, deployment or history rewrite is authorized.

The dedicated compatibility workflow runs Prisma 7.10.1, spreadsheet dependency overrides, and both together in separate disposable PostgreSQL 17 jobs. It regenerates the lockfile in CI, validates/generates the client, applies existing migrations, runs the entire backend test suite including load tests, and audits each candidate. The existing CommonJS generated client is retained for the first compatibility stage; no SQL migration is added. A separate direct migration URL is optional for the eventual runtime.

Candidates must be reviewed before adoption. The Excel experiment checks whether patched uuid, unzipper and glob versions preserve the existing workbook API. Cross-major glob API changes may require a different approach; a passing application test does not certify every ExcelJS API or dependency. Do not force npm audit fixes or adopt an unofficial fork without review. Candidate exports contain only source/configuration templates and package lockfiles, never environment values or database contents.

Prisma 7 changes TLS and connection pool behavior. Compare production connection settings, Node version and Neon direct/pooled connections before authorized deployment; do not disable certificate validation to make an upgrade work.

## First accepted candidate

Job 150633890960 (run 48974880576) passed all 99 backend tests, including workbook import/export and tenant-isolation checks. Its npm audit reported eight affected entries, down from eleven: the uuid and unzipper direct advisories are absent; one legacy glob 7.2.3 remains under archiver-utils even though a second glob 14.0.6 is present. The exact candidate package.json and npm-generated package-lock.json are accepted on main; the full audit remains blocking. Further testing is required for archive-library paths outside Mandob's workbook usage. No production deployment took place.

## Second candidate pass

The next isolated profiles apply the patched glob version at its direct parent, archiver-utils, and resolve a fresh lockfile. A targeted archive test verifies glob expansion and ZIP generation in addition to the complete application suite; the lockfile must contain no legacy glob version. The previously accepted partial fixes remain active until a replacement is verified.

## Accepted archive dependency fix

CI job 150635265468 passed archive glob expansion and ZIP generation, and 99/99 backend tests. Every glob in its npm lockfile is 14.0.6. Audit reports three high affected entries, all from the single remaining Prisma/deepmerge-ts advisory; zero moderate or critical entries. The exact tested package and lockfile are adopted on main. This verifies application and targeted archive compatibility, not every third-party API. Production has not been changed.

## Prisma compatibility decision — 2026-12-13

Combined Prisma 7 / patched archive candidate job 150635265194 passed 99 functional tests, but introduced an Effect advisory after removing its prior override. Short synthetic load at 50/100/250 concurrent users produced p95 328.4/623.2/1628.2 ms, versus 95.9/169.7/663.5 ms on Prisma 6 main job 150635957648. Different CI runs are observational, not a controlled performance proof, but these results do not justify promoting the candidate. Keep Prisma 6 active while testing a narrowly scoped deepmerge-ts 8.0.0 override and a Prisma 7 candidate retaining the patched Effect override. The complete dependency audit must remain visible and functional checks must pass. Production is unchanged.

## Accepted Prisma 6 security fix — 2026-12-13

CI job 151031279675 (run 49098599994) passed 99/99 backend tests, including migration, archive compatibility and synthetic load, and npm audit reported zero affected packages. Prisma and @prisma/client remain 6.19.3; @prisma/config now overrides deepmerge-ts to 8.0.0 and retains Effect 3.22.1. The exact candidate manifest and generated lockfile are accepted on main. This cross-major transitive override is verified against the current CLI/configuration and application test suite, not against every downstream API. Performance varies across CI runs; the 250-user p95 remains a target for further optimization. No production deployment has occurred. The combined main commit still requires CI verification; historical Git review remains a separate release blocker.
