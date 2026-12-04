'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {registerAnalyticsRoutes}=require('../src/analytics-routes');
const {validId,formatDate}=require('../src/route-helpers');

test('analytics module registers exactly the original eight read-only routes',()=>{
  const routes=[];
  registerAnalyticsRoutes((method,path,handler)=>{
    assert.equal(typeof handler,'function');
    routes.push([method,path]);
  });
  assert.deepEqual(routes,[
    ['get','/api/analytics/frequency.xlsx'],
    ['get','/api/analytics/frequency'],
    ['get','/api/analytics/summary'],
    ['get','/api/analytics/area-coverage'],
    ['get','/api/analytics/product-performance'],
    ['get','/api/analytics/product-performance/:id'],
    ['get','/api/analytics/cycles'],
    ['get','/api/analytics/rep-overview']
  ]);
});

test('extracted route helpers preserve validation and UTC date formatting',()=>{
  const id='00000000-0000-0000-0000-000000000001';
  assert.equal(validId(id),id);
  assert.throws(()=>validId('bad'),e=>e.status===400);
  assert.throws(()=>validId([id]),e=>e.status===400);
  assert.equal(formatDate(new Date('2026-11-01T22:00:00Z')),'2026-11-01');
  assert.equal(formatDate('2026-11-01'),'2026-11-01');
});
