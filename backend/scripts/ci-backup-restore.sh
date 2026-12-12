#!/usr/bin/env bash
# Synthetic recovery drill, restricted to the disposable GitHub Actions service.
# Never pass production URLs to this script.
set -euo pipefail
umask 077
if [[ "${GITHUB_ACTIONS:-}" != true || ! "${CI_POSTGRES_CONTAINER:-}" =~ ^[a-f0-9]{64}$ || -z "${RUNNER_TEMP:-}" ]]; then
  echo 'Recovery drill requires an isolated GitHub Actions PostgreSQL service.' >&2
  exit 1
fi
container="$CI_POSTGRES_CONTAINER"
source_db=mandob_test
restore_db=mandob_restore_test
dump=$(mktemp "$RUNNER_TEMP/mandob-recovery.XXXXXX")
trap 'rm -f -- "$dump"' EXIT
# Only local Unix sockets inside the CI service, not DATABASE_URL or external hosts.
pg() {
  docker exec -i "$container" psql -X -U mandob -d "$1" -v ON_ERROR_STOP=1 "${@:2}"
}
# Fail if this is not the fresh migrated fixture database.
[[ "$(pg "$source_db" -At -c 'SELECT count(*) FROM "Company"')" == 0 ]]
pg "$source_db" <<'SQL'
BEGIN;
INSERT INTO "Company" (id,name) VALUES ('restore-company','Synthetic recovery company');
INSERT INTO "CompanySettings" ("companyId","updatedAt") VALUES ('restore-company',now());
INSERT INTO "User" (id,"companyId",name,username,"passwordHash",role,"updatedAt")
VALUES ('restore-rep','restore-company','Synthetic rep','restore-test-user','NON_LOGIN_FIXTURE','REP',now());
INSERT INTO "Area" (id,"companyId",name) VALUES ('restore-area','restore-company','Synthetic area');
INSERT INTO "Doctor" (id,"companyId","areaId",name,specialty)
VALUES ('restore-doctor','restore-company','restore-area','Synthetic doctor','Cardiology');
INSERT INTO "Product" (id,"companyId",name) VALUES ('restore-product','restore-company','Synthetic product');
INSERT INTO "Visit" (id,"clientVisitId","companyId","repId",type,"visitDate",latitude,longitude,"locationAccuracy","locationCapturedAt")
VALUES ('restore-visit','restore-client-visit','restore-company','restore-rep','DOCTOR',DATE '2026-01-01',0,0,10,now());
INSERT INTO "VisitTarget" (id,"visitId","doctorId","areaIdAtVisit","sampleQuantities")
VALUES ('restore-target','restore-visit','restore-doctor','restore-area','[{"productId":"restore-product","quantity":3}]'::jsonb);
INSERT INTO "VisitProduct" ("visitId","productId",quantity) VALUES ('restore-visit','restore-product',3);
INSERT INTO "SampleStock" (id,"companyId","productId","holderType","holderId",quantity,"updatedAt")
VALUES ('restore-stock','restore-company','restore-product','REP','restore-rep',7,now());
COMMIT;
SQL
docker exec "$container" pg_dump -U mandob -d "$source_db" --format=custom --no-owner --no-acl > "$dump"
test -s "$dump"
docker exec -i "$container" pg_restore --list < "$dump" > /dev/null
# createdb deliberately fails if a database with this name already exists.
# No DROP, CLEAN or destructive restore against an existing database.
docker exec "$container" createdb -U mandob "$restore_db"
docker exec -i "$container" pg_restore -U mandob -d "$restore_db" --exit-on-error --single-transaction --no-owner --no-acl < "$dump"
# Check the actual domain relationships and per-recipient JSON allocation.
query=$(cat <<'SQL'
SELECT count(*) FROM "Company" c
JOIN "CompanySettings" s ON s."companyId"=c.id
JOIN "Visit" v ON v."companyId"=c.id
JOIN "User" u ON u.id=v."repId" AND u."companyId"=c.id
JOIN "VisitTarget" t ON t."visitId"=v.id
JOIN "Doctor" d ON d.id=t."doctorId" AND d."companyId"=c.id
JOIN "Area" a ON a.id=t."areaIdAtVisit" AND a.id=d."areaId" AND a."companyId"=c.id
JOIN "VisitProduct" vp ON vp."visitId"=v.id
JOIN "Product" p ON p.id=vp."productId" AND p."companyId"=c.id
JOIN "SampleStock" st ON st."companyId"=c.id AND st."productId"=p.id AND st."holderId"=u.id
WHERE c.id='restore-company' AND u.role='REP' AND vp.quantity=3 AND st.quantity=7
  AND st."holderType"='REP' AND t."sampleQuantities"='[{"productId":"restore-product","quantity":3}]'::jsonb;
SQL
)
for db in "$source_db" "$restore_db"; do
  [[ "$(pg "$db" -At -c "$query")" == 1 ]]
done
source_migrations=$(pg "$source_db" -At -c 'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL')
restored_migrations=$(pg "$restore_db" -At -c 'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL')
[[ "$source_migrations" =~ ^[1-9][0-9]*$ && "$source_migrations" == "$restored_migrations" ]]
source_constraints=$(pg "$source_db" -At -c "SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype='f'")
restore_constraints=$(pg "$restore_db" -At -c "SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype='f'")
[[ "$source_constraints" =~ ^[1-9][0-9]*$ && "$source_constraints" == "$restore_constraints" ]]
echo "Recovery drill passed: synthetic visit, sample allocation, stock, migration history and foreign keys restored."
