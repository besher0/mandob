'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {registerReportRoutes}=require('../src/report-routes');
const legacy=require('../src/routes');
const service=require('../src/rep-report-service');
const scope=require('../src/medical-scope');

test('extracted reporting endpoints preserve the six method/path pairs',()=>{
  const registered=[];
  registerReportRoutes((method,path,handler)=>{
    assert.equal(typeof handler,'function');
    registered.push([method,path]);
  },()=>{throw Error('registration must not write');});
  assert.deepEqual(registered,[
    ['get','/api/rep-report'],['post','/api/rep-reports'],
    ['get','/api/rep-reports'],['get','/api/rep-reports/:id'],
    ['get','/api/reports/visits'],['get','/api/reports/visits.xlsx']
  ]);
});

test('legacy exports reference the same extracted access and report functions',()=>{
  assert.strictEqual(legacy.canReadSubmittedReport,service.canReadSubmittedReport);
  assert.strictEqual(legacy.calculateRepReport,service.calculateRepReport);
  assert.strictEqual(legacy.repFilter,scope.repFilter);
  assert.strictEqual(legacy.entityFilter,scope.entityFilter);
  assert.strictEqual(legacy.managerCanSeeRep,scope.managerCanSeeRep);
});

test('medical visibility keeps manager and representative tenant boundaries',()=>{
  const rep={id:'rep',companyId:'company',role:'REP'};
  const manager={companyId:'company',role:'TEAM_MANAGER',teamId:'team'};
  assert.deepEqual(scope.repFilter(rep),{companyId:'company',id:'rep'});
  assert.deepEqual(scope.repFilter(manager),{companyId:'company',role:'REP',teamId:'team'});
  assert.deepEqual(scope.doctorFilter(rep),{companyId:'company',OR:[
    {area:{repAreas:{some:{repId:'rep'}}}},
    {doctorAreas:{some:{area:{repAreas:{some:{repId:'rep'}}}}}}
  ]});
  assert.equal(scope.managerCanSeeRep(manager,{companyId:'other',role:'REP',teamId:'team'}),false);
  assert.equal(scope.managerCanSeeRep(manager,{companyId:'company',role:'REP',teamId:'team'}),true);
});
