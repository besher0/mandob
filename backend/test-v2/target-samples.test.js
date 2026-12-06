'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {parseTargetSamples}=require('../src/target-samples');
const a=randomUUID(),b=randomUUID(),p=randomUUID(),q=randomUUID();
const row=(targetId,quantity)=>({targetId,products:[{productId:p,quantity}]});
test('recipient allocations aggregate a product once and preserve explicit zero distributions',()=>{
  const result=parseTargetSamples([a,b],[row(a,3),row(b,4)]);
  assert.deepEqual(result.products,[{productId:p,quantity:7}]);
  assert.deepEqual(result.byTarget.get(a),[{productId:p,quantity:3}]);
  assert.deepEqual(parseTargetSamples([a,b],[row(a,3),{targetId:b,products:[]}]).byTarget.get(b),[]);
});
test('reject incomplete, duplicate, foreign, invalid and excessive allocations',()=>{
  for(const raw of [[row(a,1)],[row(a,1),row(a,1)],[row(a,1),row(q,1)],
    [row(a,0),row(b,1)],[row(a,-1),row(b,1)],[row(a,1.5),row(b,1)],
    [row(a,1000000),row(b,1)],[{targetId:a,products:[{productId:p,quantity:1},{productId:p,quantity:1}]},row(b,1)]])
    assert.equal(parseTargetSamples([a,b],raw),null);
});
