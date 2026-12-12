'use strict';

// Intentionally require an explicit disposable database URL, never dotenv
// fallback. Unit tests also receive an isolated placeholder URL so an accidental
// Prisma call cannot reach a configured remote production database.
const TEST_FLAGS=['RUN_DB_TESTS','RUN_PERF_TESTS','RUN_LOAD_TESTS','RUN_SUSTAINED_LOAD_TESTS'];
const SAFE_UNIT_URL='postgresql://test:test@127.0.0.1:1/mandob_test?schema=public';
function testDatabaseEnvironment(env){
  if(env.NODE_ENV==='production')throw new Error('Tests cannot run in production mode');
  if(!TEST_FLAGS.some(flag=>env[flag]==='1'))return {databaseUrl:SAFE_UNIT_URL};
  const unsafe=()=>new Error('Database tests require an explicit loopback PostgreSQL URL for mandob_test');
  let url;
  try{url=new URL(env.DATABASE_URL||'');}catch{throw unsafe();}
  if(!['postgresql:','postgres:'].includes(url.protocol)||
     !['localhost','127.0.0.1','[::1]'].includes(url.hostname)||
     url.pathname!=='/mandob_test'||url.hash)throw unsafe();
  // Only known Prisma connection parameters. Reject host, socket and database
  // overrides as well as duplicate or unknown query options.
  const allowed=new Set(['schema','connection_limit','pool_timeout','connect_timeout','sslmode']);
  const seen=new Set();
  for(const [key,value] of url.searchParams){
    if(!allowed.has(key)||seen.has(key))throw unsafe();
    seen.add(key);
    if(key==='schema'&&value!=='public')throw unsafe();
    if(key==='sslmode'&&!['disable','prefer','require'].includes(value))throw unsafe();
    if(['connection_limit','pool_timeout','connect_timeout'].includes(key)&&
       (!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))))throw unsafe();
  }
  return {databaseUrl:url.href};
}
function protectTestEnvironment(env=process.env){
  const {databaseUrl}=testDatabaseEnvironment(env);
  env.DATABASE_URL=databaseUrl;
  env.NODE_ENV='test';
  return databaseUrl;
}
module.exports={testDatabaseEnvironment,protectTestEnvironment};
