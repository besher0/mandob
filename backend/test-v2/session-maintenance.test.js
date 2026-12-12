'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pruneExpiredSessions,startSessionMaintenance}=require('../src/session-maintenance');

test('expired sessions are deleted in bounded indexed batches, expiry is rechecked',async()=>{
  const now=new Date('2026-01-01T00:00:00Z');
  const queries=[],deletes=[];
  const prisma={authSession:{
    async findMany(query){queries.push(query);return [{tokenHash:'a'},{tokenHash:'b'}];},
    async deleteMany(query){deletes.push(query);return {count:1};}
  }};
  assert.equal(await pruneExpiredSessions(prisma,{now,batchSize:2,maxBatches:3}),3);
  assert.equal(queries.length,3);assert.equal(deletes.length,3);
  for(const q of queries){
    assert.deepEqual(q.where,{expiresAt:{lte:now}});assert.equal(q.take,2);
    assert.deepEqual(q.select,{tokenHash:true});
  }
  for(const q of deletes)assert.deepEqual(q.where,{expiresAt:{lte:now},tokenHash:{in:['a','b']}});
  await assert.rejects(pruneExpiredSessions(prisma,{batchSize:1001}),/Invalid/);
});
test('maintenance does not overlap, stop waits for work, and logs contain no secrets',async()=>{
  let fire,release,cleared=0,calls=0;
  const logs=[];
  const service=startSessionMaintenance({},{
    schedule(fn){fire=fn;return {unref(){}};},cancel(){cleared++;},
    logger:{info:v=>logs.push(v),error:v=>logs.push(v)},
    prune:()=>{calls++;return new Promise(resolve=>{release=resolve;});}
  });
  const a=fire(),b=fire();assert.equal(a,b);
  await Promise.resolve();assert.equal(calls,1);
  const stopped=service.stop();release(2);
  await stopped;assert.equal(cleared,1);
  await fire();assert.equal(calls,1);
  assert.deepEqual(logs,['MANDOB_SESSION_CLEANUP {"removed":2}']);
});
test('maintenance logs a generic error and allows a later retry',async()=>{
  let calls=0;
  const logs=[];
  const service=startSessionMaintenance({},{
    schedule(){return {};},cancel(){},
    logger:{info:v=>logs.push(v),error:v=>logs.push(v)},
    prune:async()=>{if(++calls===1)throw Error('private token');return 1;}
  });
  await service.tick();await service.tick();await service.stop();
  assert.equal(calls,2);assert.deepEqual(logs,['MANDOB_SESSION_CLEANUP_FAILED','MANDOB_SESSION_CLEANUP {"removed":1}']);
});
