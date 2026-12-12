'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {registerLeaveRoutes}=require('../src/leave-routes');
const {requireCompany}=require('../src/route-helpers');

test('leave module preserves all five original method/path pairs',()=>{
  const routes=[];
  registerLeaveRoutes((method,path,handler)=>{
    assert.equal(typeof handler,'function');
    routes.push([method,path]);
  });
  assert.deepEqual(routes,[
    ['get','/api/rep-leave-balance'],['get','/api/leaves'],
    ['post','/api/leaves'],['get','/api/leaves/:id/attachment'],
    ['patch','/api/leaves/:id/status']
  ]);
});

test('shared company guard preserves explicit super-admin rejection',()=>{
  assert.equal(requireCompany({user:{role:'REP',companyId:'company'}}),'company');
  assert.throws(()=>requireCompany({user:{role:'SUPER_ADMIN',companyId:'company'}}),
    error=>error.status===403);
});
