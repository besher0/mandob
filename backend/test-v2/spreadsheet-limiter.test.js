'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createSpreadsheetLimiter}=require('../src/spreadsheet-limiter');

test('spreadsheet concurrency is bounded without queuing work and releases successful slots',async()=>{
  const run=createSpreadsheetLimiter(2);
  let releaseA,releaseB,started=0;
  const a=run(()=>{started++;return new Promise(resolve=>{releaseA=resolve;});});
  const b=run(()=>{started++;return new Promise(resolve=>{releaseB=resolve;});});
  await assert.rejects(run(()=>{started++;}),{status:503,code:'SPREADSHEET_BUSY'});
  assert.equal(started,2);
  releaseA('ok');assert.equal(await a,'ok');
  assert.equal(await run(()=>42),42);
  releaseB('done');assert.equal(await b,'done');
});
test('both asynchronous and synchronous spreadsheet errors release the slot',async()=>{
  const run=createSpreadsheetLimiter(1);
  await assert.rejects(run(async()=>{throw Error('async failure');}),/async failure/);
  await assert.rejects(run(()=>{throw Error('sync failure');}),/sync failure/);
  assert.equal(await run(()=>true),true);
  assert.throws(()=>createSpreadsheetLimiter(0),/Invalid/);
});
