'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {canEditVisit}=require('../src/visit-edit-service');
const createdAt=new Date('2027-01-01T10:00:00Z');
const start=createdAt.getTime();
test('representative window ends exactly five hours after original closure',()=>{
  const rep={role:'REP'},visit={createdAt};
  assert.equal(canEditVisit(rep,visit,start-1),false);
  assert.equal(canEditVisit(rep,visit,start),true);
  assert.equal(canEditVisit(rep,visit,start+18000000-1),true);
  assert.equal(canEditVisit(rep,visit,start+18000000),false);
  assert.equal(canEditVisit(rep,visit,start+36000000),false);
});
test('managers have no time limit',()=>{
  for(const role of ['TEAM_MANAGER','COMPANY_ADMIN'])
    assert.equal(canEditVisit({role},{createdAt},start+365*86400000),true);
});
