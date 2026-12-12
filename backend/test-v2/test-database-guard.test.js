'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const {testDatabaseEnvironment,protectTestEnvironment}=require('./test-database-guard');

test('database tests accept explicit local test database and reject remote or ambiguous targets',()=>{
  const flags={RUN_DB_TESTS:'1'};
  const valid='postgresql://test:test@localhost:5432/mandob_test?schema=public';
  assert.equal(testDatabaseEnvironment({...flags,DATABASE_URL:valid}).databaseUrl,valid);
  for(const url of [
    '', 'postgresql://u:p@remote.example/mandob_test',
    'postgresql://u:p@localhost/production',
    'postgresql://u:p@localhost/mandob_test?host=remote.example',
    'postgresql://u:p@localhost/mandob_test?schema=other',
    'postgresql://u:p@localhost/mandob_test?schema=public&schema=public',
    'postgresql://u:p@localhost/mandob_test?database=production',
    'file:///mandob_test'
  ])assert.throws(()=>testDatabaseEnvironment({...flags,DATABASE_URL:url}),/explicit loopback/);
  for(const flag of ['RUN_PERF_TESTS','RUN_LOAD_TESTS','RUN_SUSTAINED_LOAD_TESTS'])
    assert.throws(()=>testDatabaseEnvironment({[flag]:'1'}),/explicit loopback/);
  assert.throws(()=>testDatabaseEnvironment({...flags,DATABASE_URL:valid,NODE_ENV:'production'}),/production mode/);
});
test('unit-only runs overwrite remote database configuration with unreachable loopback',()=>{
  const env={DATABASE_URL:'postgresql://private:secret@remote.example/production'};
  protectTestEnvironment(env);
  assert.equal(env.NODE_ENV,'test');
  assert.match(env.DATABASE_URL,/127\.0\.0\.1:1\/mandob_test/);
  assert.doesNotMatch(env.DATABASE_URL,/private|secret|remote/);
});
test('test preload rejects unsafe database URL before executing test body without leaking credentials',()=>{
  const preload=path.join(__dirname,'test-environment.js');
  const child=spawnSync(process.execPath,['--require',preload,'-e','console.log("BODY_EXECUTED")'],{
    env:{...process.env,RUN_DB_TESTS:'1',NODE_ENV:'test',
      DATABASE_URL:'postgresql://private:secret@remote.example/production'},
    encoding:'utf8'
  });
  assert.notEqual(child.status,0);
  assert.doesNotMatch(child.stdout,/BODY_EXECUTED/);
  assert.match(child.stderr,/explicit loopback/);
  assert.doesNotMatch(child.stderr,/private:secret|remote\.example/);
});
