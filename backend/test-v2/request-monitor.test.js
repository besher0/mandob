'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {createRequestMonitor}=require('../src/request-monitor');
test('request monitor aggregates timing/status and resets without logging private values',()=>{
  let now=0;
  const logs=[];
  const monitor=createRequestMonitor({now:()=>now,log:v=>logs.push(v),requestId:()=>'server-id'});
  function request(status,elapsed,aborted=false){
    const res=new EventEmitter();
    res.statusCode=status;
    res.setHeader=(k,v)=>{assert.equal(k,'X-Request-Id');assert.equal(v,'server-id')};
    monitor.middleware({url:'/private?id=secret',body:{password:'secret'}},res,()=>{});
    now+=elapsed;
    res.writableFinished=!aborted;
    if(!aborted)res.emit('finish');
    res.emit('close');
  }
  request(200,20);request(429,80);request(503,1800);request(200,3,true);
  const summary=monitor.flush();
  assert.equal(summary.completed,3);
  assert.equal(summary.aborted,1);
  assert.equal(summary.limited,1);
  assert.equal(summary.slow,1);
  assert.deepEqual(summary.status,{'2xx':1,'3xx':0,'4xx':1,'5xx':1,other:0});
  assert.equal(summary.maxMs,1800);
  assert.equal(summary.p95UpperMs,2500);
  assert.equal(logs.length,1);
  assert.doesNotMatch(JSON.stringify(logs),/secret|private|server-id/);
  assert.equal(monitor.flush(),null);
});
