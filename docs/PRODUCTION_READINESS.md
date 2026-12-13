# Production readiness runbook — review only

The merged main branch is not authorized for deployment merely by passing CI. All CI database tests use disposable PostgreSQL; never point them at production or Neon.

## Before deployment approval

- Verify the deployment diff, complete functional and visual tests, dependency audits, and historical-secret remediation. Do not treat passing unit tests as an independent security certification.
- Review historical SQLite exposure privately. Rotate potentially reused credentials, take protected backups, coordinate any history rewrite across repository refs and clones, and obtain separate owner approval. Do not place the old archives or credentials into CI logs.
- Confirm production Node version, HTTPS origin, reverse proxy, firewall, database connection limits, cookie flags, systemd user and filesystem permissions. Keep environment values and credentials outside Git. Set `TRUST_PROXY=1` only if exactly one trusted reverse proxy is enforced by network configuration.
- Review server and database resource measurements from a representative staging environment, including network latency. Synthetic CI request bursts are not a production capacity guarantee.
- Verify restorable database backups and conduct a restore drill into a separate database. A backup existing alone is not proof of recovery.
- Record the currently deployed commit, artifacts, deployment steps and rollback owner. Do not run any migration or deploy until explicitly approved.

## Operational checks

- `GET /healthz` checks PostgreSQL connectivity and is non-cacheable. Probe it through the intended reverse proxy from a trusted monitor. Track 5xx/429 responses, p95/p99 latency, CPU, RSS, DB pool saturation, disk space and backup success. Do not log request bodies, passwords, cookies or GPS data.
- The API now drains HTTP requests before disconnecting Prisma. It has a 30-second shutdown deadline; configure the service manager stop timeout above that deadline and verify restart behavior in staging. A forced stop exits nonzero and may interrupt in-flight work.
- Use a separate staging configuration and synthetic users. Test login/logout, role isolation, GPS capture, visit idempotency, Excel imports/exports, representative transfers and coverage attribution.
- Keep rollback instructions aligned with schema compatibility. The merged main includes the 20261206180000_visit_target_samples migration from product work; compare all pending migrations against the actual deployed commit. Prove compatibility or restore procedures before rollout.

## Local verification and limitations

Run `npm ci`, `npm run check`, and `npm run test:coverage` in backend; run `npm ci`, `npm run test:coverage`, and `npm run build` in frontend/react. Database tests are opt-in. The HTTP load stage requires `RUN_PERF_TESTS=1` and `RUN_LOAD_TESTS=1`, a loopback PostgreSQL URL named `mandob_test`, and a non-production environment. It seeds synthetic records and measures simultaneous read bursts under a single authenticated session. With `RUN_SUSTAINED_LOAD_TESTS=1`, it also creates 250 distinct synthetic admin accounts/sessions and runs bounded, approximately five-second read stages at 50, 100 and 250 concurrent virtual users (maximum 20 requests per user per stage). The client and API run in the same process, and the reported CPU/RSS include both. These short read-only stages do not establish production capacity or write throughput. All performance fixtures require the loopback `mandob_test` database, even when HTTP load is disabled.

Coverage reports use Node's native coverage instrumentation and include executed backend src/**/*.js and frontend src/**/*.mjs modules only, excluding test files. Unloaded files are not included. Frontend numbers describe the modules executed by Node tests, not complete rendered TSX/browser coverage. Browser smoke tests separately exercise the existing role screens. No arbitrary coverage threshold is imposed before an accurate baseline exists.

## API rate limiting and operational metrics

- Authenticated reads (GET/HEAD) default to 600 requests per user per 60 seconds; writes default to 120. Configure API_READ_RATE_LIMIT and API_WRITE_RATE_LIMIT as positive integers. Logout is exempt; login retains its separate controls. HTTP 429 responses carry Retry-After. Counters are bounded and process-local; they reset on restart and do not provide distributed or edge-level protection. Tune with representative workloads before production rollout; enforce network-level limits at the reverse proxy separately.
- The API emits MANDOB_HTTP_METRICS aggregate status counts, 429/slow request counts, aborted requests, maximum latency and an approximate p95 upper bound every 60 seconds when traffic exists. No paths, user identifiers, coordinates, cookies or payloads are logged. X-Request-Id is server-generated. Collect stdout via systemd or a log collector and configure alerts separately. The in-process summary is not a full monitoring service.

- Pre-authentication admission control limits all API traffic to 12,000 requests per source IP per minute, including a separate 180 login attempts per source per minute. It executes before body parsing and session database lookup. OPTIONS is exempt; even logout remains subject to the generous shared source ceiling, although it is exempt from the authenticated user quota. Configure API_SOURCE_RATE_LIMIT and API_LOGIN_SOURCE_RATE_LIMIT in staging. Express req.ip is only trustworthy when the configured reverse proxy is enforced. Shared NATs and IPv6 address rotation require operational review; this is not a distributed DDoS defense.

## Backup and recovery verification

- The `backup-recovery` CI job migrates a fresh disposable PostgreSQL 17 service, inserts synthetic company, rep, doctor, visit and sample-stock data, produces a custom-format pg_dump, and restores it into a newly created separate database. It verifies the visit relationships, JSON sample allocation, stock, migration history and foreign-key count. The temporary dump is deleted and never uploaded. The script refuses normal non-CI execution and never accepts a production connection URL.
- This tests logical recovery, not production backup scheduling, retention, encryption, roles/ACL restoration, point-in-time recovery or Neon recovery time. Before rollout, configure a protected off-host backup destination and retention policy, use a direct PostgreSQL connection for logical backups, keep credentials outside Git, and perform an authorized restore into an isolated environment. Never overwrite the production database to test a restore. Record the achieved recovery time and recovery point.

## External health monitoring

- `/livez` checks the HTTP process without using PostgreSQL. `/healthz` checks database readiness; it returns a generic HTTP 503 after a two-second database probe deadline and coalesces concurrent checks while the original database query settles. Both responses are non-cacheable. Configure the reverse proxy to expose only the intended health routes and enforce its own rate limits.
- From a separate trusted monitoring host, use `npm run health:probe -- https://your-domain.example/healthz` in `backend`, or invoke `node scripts/health-probe.js` with `MANDOB_HEALTH_URL`. The probe accepts HTTPS (HTTP is limited to loopback), rejects redirects/credentials/query strings, defaults to a five-second timeout and emits sanitized JSON with status, elapsed milliseconds and exit code (0 ready, 1 unhealthy, 2 configuration error). The monitor is not installed or scheduled by this change; configure it separately, with alert routing and failure thresholds approved by the operator.

## Visit history benchmark decision

The experimental two-query JSON aggregation path (83e4993) was functionally correct but slower in CI: 47.2 ms for 100 rows versus 11.6 ms for the existing narrow Prisma projection in the same run. Restore the original scoped Prisma read path, retain the independent Map-based product-name lookup, and keep load results observational. Do not retain a slower query solely to reduce the query count.

## Expired session maintenance

The API process prunes only expired session rows every 15 minutes using the existing expiresAt index, with at most four batches of 500 rows per run. It rechecks expiry on deletion, never overlaps runs, emits only an aggregate removed count or a generic failure message, and stops before Prisma disconnects. Active sessions, login expiry policy and audit records are unchanged. This is automatic on deployment of this code, not a production cleanup performed during CI. Test it against disposable PostgreSQL first.

## Spreadsheet resource protection

The four XLSX endpoints (doctor import preview, medical directory export, visit export, frequency export) share two concurrent processing slots per API process. Saturation returns a retryable 503 with Retry-After; failures release slots in finally. Existing file-size, row-count, validation and access rules are retained. The limit covers work after the raw import upload has been parsed, not network upload concurrency or response transmission. Configure reverse-proxy connection and upload limits separately. Team manager representative provisioning now uses the same bounded asynchronous password hash path as other administrative provisioning routes.

## Browser request lifecycle

The shared JSON API client applies a 60-second timeout to fetch and body parsing, preserves caller cancellation, and never automatically retries writes. A timeout does not establish whether the server committed a mutation. The SPA request cache keeps identical in-flight requests coalesced until completion, starts its 20-second TTL on success, bounds pending entries and aborts cached requests on session clear. The login and successful logout transitions explicitly clear the cache. Binary downloads outside the JSON helper retain their existing behavior.

## Test database safety

Both backend npm test commands preload a shared safety guard before loading tests. Database-enabled runs require an explicit loopback PostgreSQL connection URL targeting mandob_test, with only allowlisted Prisma URL options; production mode and remote database URLs are refused. Unit-only runs replace the database URL with an unreachable loopback placeholder. This is a local-test safety boundary, not a guarantee against deliberately bypassing the npm commands or forwarding a loopback port to production. Never use such a tunnel during testing.

## CI code and permission checks

`npm run check` automatically discovers JavaScript in backend src, scripts and test-v2 (including nested files), runs Node syntax checks without executing them, and fails if any file cannot be checked. CI workflows default to read-only repository permissions, do not persist checkout credentials, and use bounded job timeouts. Audit failures remain blocking, not suppressed.

## HTTP startup and connection limits

The server validates configuration before importing the application: production requires a canonical HTTPS WEB_ORIGIN (no trailing slash or path), a PostgreSQL DATABASE_URL, valid proxy flag and bounded port/timeouts. Invalid settings fail startup without echoing connection credentials. HOST is optional to preserve existing binding behavior; set HOST=127.0.0.1 only when the reverse proxy is on the same host. Node HTTP limits default to 15 seconds for headers, 120 seconds for receiving the entire request, 5 seconds keep-alive and 100 headers. These limits are not execution deadlines for database queries or handlers. Before deployment verify the actual service environment, HTTPS origin, Nginx routing and upload timeouts; do not assume production is already configured correctly.

## Dashboard request reduction

Team manager navigation uses the already scoped dashboard report/leave totals rather than fetching report and leave lists for badges (totals are now accurate even beyond old list caps). Team manager home asks for only five recent visits instead of 200 and builds representative coverage totals in one pass. Company home removes unused dashboard/settings reads and asks for area coverage only instead of a frequency-plus-coverage response; it skips hidden governorate aggregations. Business coverage rules and API authorization are unchanged. Verify real network timings in staging before claiming production latency gains.

Company dashboard weekly visit statistics now request `view=area-targets` from the existing visit report route. It projects only visit IDs and recorded target area IDs, using the same scope, validated filters, pagination cap and ordering as the detailed report. Existing clients and Excel export retain the full response. Integration checks compare scoped projections for company, team and foreign-company accounts and reject representatives. This deliberately preserves the existing governorate aggregation semantics rather than redefining historical visit attribution.

## Browser startup bundle budget

Route implementations are lazy-loaded behind the existing authenticated layout. Login, navigation and shared primitives remain eager; page code is requested on demand without changing paths, props or authorization. The pre-change production build emitted a 626.80 kB initial JS chunk (169.20 kB gzip) and 380.05 kB initial CSS (56.85 kB gzip). CI now measures the complete statically reachable manifest asset set, deduplicates common chunks, excludes dynamic route assets, and enforces 400 kB raw / 115 kB gzip JavaScript and 410 kB raw / 65 kB gzip CSS budgets. These are build-size budgets, not measured browser latency. Stylesheet ordering stays unchanged for legacy visual parity. Assess the actual build and browser smoke results before release.

## Controlled visit query experiment

The optional Visit relation strategy benchmark workflow enables Prisma relationJoins only in the disposable CI-generated client. It compares query and join on identical PostgreSQL fixtures (1,200 rounds, three medical targets and two products per round, plus a separate company), checks normalized response parity across role scopes, paging, historical areas and sample allocations, then alternates six timed batches at 1/20/50 concurrent queries. The active schema, runtime endpoint, database migrations and client remain unchanged. The results measure query execution under controlled synthetic workloads, not end-to-end production latency. A preview feature should not be promoted merely because a single timing sample is faster; review feature maturity, repeated benchmarks and full integration behavior first.

## Visit strategy and representative weekly count — 2026-12-13

Controlled benchmark run 49099421283 confirmed query/join response parity, but the existing query strategy was faster (p95 9.15/70.88/172.7 ms at 1/20/50 concurrent queries; preview join 42.19/370.27/740.34 ms). Retain the current production query strategy and do not enable relationJoins. This is a synthetic workload, not production timing.

The representative home now uses the existing report route with view=target-count for its rolling seven-day count. It performs one scoped VisitTarget count instead of calculating the full report and current-cycle coverage again. Date validation, inclusive range, representative/company scope, visit-type semantics and other report responses are unchanged. Integration checks compare the new result to the complete report, including foreign-account isolation and invalid dates. An alternating same-fixture benchmark reports median execution time and serialized response bytes for both views.

## Area coverage database aggregation

The area coverage service now groups authorized medical visit targets in PostgreSQL by historical team (or solo representative), doctor and recorded area. Parameterized filters preserve the company, cycle, medical type and visible historical scope. It retains the existing 100,000 raw-record cap, preserves unknown historical areas, and keeps capped per-area and deduplicated team calculations in the existing pure function. There are no migrations or caches. CI compares the grouped result to the previous paginated row reader on the same fixtures, including null areas, and reports paired medians. Do not equate synthetic SQL timing with production page latency.

## Frequency report aggregation

Frequency now aggregates by doctor, historical team and actual representative inside PostgreSQL. The existing scoped predicates (team, solo and personal-goal history), cycle intersection, archived-doctor rules and goal calculations are retained. For exceptionally large grouped sets above 100,000 rows, the service falls back to the existing paginated reader rather than imposing a new business limit or truncating counts. No schema changes or cross-request cache. Tests compare complete report output with the old reader on the same fixtures, including team transfers and individual quotas. CI reports alternating median execution times for the full frequency report; production timing requires independent measurement.

## Isolated API load diagnostics

The optional isolated-load workflow runs the existing authenticated synthetic HTTP workload against a separate loopback API child process. The API and generator report CPU and event-loop delay independently; the API additionally reports memory and aggregate request-handler timing/status. It preserves the same synthetic fixtures and 50/100/250-user stages and shuts down the child before deleting fixtures. This isolates Node processes, not hardware: PostgreSQL and both processes still share the CI runner. The existing normal CI load test remains unchanged when the optional flag is disabled. Neither test establishes production capacity or a long-duration soak result.

## Paced stability diagnostics

Isolated API diagnostics now include separate burst and 90-second paced profiles on disposable PostgreSQL services. The paced profile schedules 250 distinct authenticated synthetic users once every two seconds with staggered starts (125 requests/s target, 11,250 scheduled requests across three 30-second observation windows). It does not replay missed slots or overlap requests per user. Normal source/user admission limits are preserved; burst and paced runs use independent fresh APIs so their traffic does not share rate-limit windows. Each window requires valid responses, zero failures/aborts/rate limits, at least 90% of slots completed and matching API-side request counts. CPU, memory, p95/p99 and endpoint metrics are reported per window; no fixed latency or memory threshold is asserted without a target machine. This is a short stability diagnostic, not a multi-hour soak or a production capacity guarantee. The previous isolated burst run 49100588542 observed p95 80.4/143.4/346.9 ms at 50/100/250 users with zero failed requests, but its results cannot be compared causally to earlier same-process benchmarks.

## Company dashboard count query

Company administrator dashboard counts are computed in one parameterized SQL statement with seven tenant-filtered count subqueries instead of seven separate Prisma requests. This uses exactly the existing simple company-admin predicates (including active-only medical directories, all representatives and visits, pending leaves, and all report submissions). Team-manager and representative paths retain the original Prisma scopes. The SQL result uses one database statement snapshot rather than seven independently scheduled reads; no schema, cache, or authorization change is involved. CI compares the whole response with the previous implementation across isolated companies and before/after doctor archive, and reports paired medians on synthetic data. Review observed timing before making production performance claims.

## Public deployment smoke check

After authorized rollout, run `npm run deployment:probe -- https://your-domain.example` from backend on a trusted host. The probe makes only unauthenticated GET/HEAD requests, rejects redirects and credential-bearing URLs, bounds body reads and validates same-origin production entry assets, MIME types, anonymous /api/me rejection and no-store/nosniff headers, /livez and /healthz, and HTML cache revalidation. Long immutable entry-asset caching is advisory. It expects both health routes to be exposed intentionally; if they are private, run the health check separately on the trusted interface and review the public probe finding instead of exposing an internal route blindly. Output contains check names/status/timings only. It does not execute JS, inspect dynamic chunks, log in, change configuration, deploy, or prove production capacity. Exit 0 means required checks pass, 1 means a required check failed, and 2 means invalid configuration. This checks observed edge behavior, not all Nginx directives. A failed check is a diagnostic; inspect actual proxy and service settings before editing them.

## Lazy route failure recovery

Authenticated pages have a route-keyed React error boundary inside the navigation shell. A failed module request or page render displays a generic Arabic error and an explicit reload button rather than blanking the entire authenticated application. Reload warns about unsaved edits and unknown write outcomes; no automatic reload loop or automatic mutation replay. Navigation to another section resets the route boundary. Existing browser smoke additionally aborts the sales lazy module in a fresh browser context, checks the error and shell, then removes the fault and checks explicit reload recovery. This handles page-level failures after the shell has loaded; missing initial entry assets still require correct static deployment. Preserve older hashed assets for active tabs during a rollout and revalidate the HTML entry.

## Representative home payloads

The home card requests `/rep-plan?view=home`, a single parameterized PostgreSQL count statement scoped to the active authenticated representative. It preserves the full plan's team-versus-custom active-product selection, avoids loading product detail, stock, instructions or sorting, and returns only `dailyTarget` and `productCount`. The original detailed `/rep-plan` remains unchanged for existing callers. The home now requests `/analytics/area-coverage` directly instead of serializing unused frequency items from `/analytics/rep-overview`; the underlying historical coverage computation remains unchanged, so this is a payload reduction, not a second frequency-query elimination. Regression tests compare the plan for both assignments, inactive products, empty and foreign company scopes, and coverage equality. CI measures paired medians and bytes on a synthetic 50-product fixture. Production timing requires a separate authenticated read measurement.

## Production timing triage and acceptance

The existing Nginx `mandob_timing` access log can be summarized locally with `node backend/scripts/analyze-nginx-timing.js /var/log/nginx/mandob-timing.log 2026-12-13T12:26:47+01:00` from the repository root. The optional ISO 8601 cutoff separates samples from before and after deployment; use the actual deployed timestamp. The analyzer reads a bounded tail of the current file only (not rotated logs), groups recognized paths and masks unknown segments/IDs, and prints aggregate counts and successful-response total/upstream p50/p95/max as applicable. Multi-upstream retries are excluded from upstream percentiles. Low-sample percentiles are descriptive, not service-level proof. No secrets, request headers, query strings or raw log lines are printed. Select optimization targets based on volume, p95 and user-visible delay. Separately verify production role workflows, measured latency on representative devices/networks, non-root service isolation, private history review, off-host encrypted backups with scheduled restore verification, and externally delivered uptime alerts. Passing a deployment probe or dependency audit is not certification of perfect security or reliability.

## Workspace home projection

`/api/rep-workspace-summary?view=home` returns the same doctor, pharmacy and hospital summary objects without per-entity visit counts, last dates or targets. The full endpoint remains available unchanged to detailed screens. The grouped visit query omits MAX(visitDate) for the home view; the independent cycle/settings, pharmacy and hospital reads begin concurrently with the doctor specialty lookup. This reduces unnecessary waiting and serialization without changing the existing visibility rules or goal calculations. Integration checks compare both views before and after a visit, across tenants and for denied requests. Production latency improvement must be measured; the separate projection has its own client cache key and does not prepopulate the detailed workspace cache.
