'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {computeAreaCoverage}=require('../src/area-coverage-service');

test("each doctor's completed visit affects only its recorded area",()=>{
  const frequency={items:[{
    id:'doctor-1',teamId:'team-A',teamName:'Team A',
    representatives:[{id:'rep-1'},{id:'rep-2'}],grade:'A',target:4,done:2
  }]};
  const doctors=new Map([['doctor-1',{
    areaId:'north',doctorAreas:[{areaId:'north'},{areaId:'south'}]
  }]]);
  const repAreas=[{repId:'rep-1',areaId:'north'},{repId:'rep-2',areaId:'south'}];
  const visit={teamIdAtVisit:'team-A',repId:'rep-1'};
  const records=[
    {doctorId:'doctor-1',areaIdAtVisit:'north',visit},
    {doctorId:'doctor-1',areaIdAtVisit:'north',visit}
  ];
  const result=computeAreaCoverage(frequency,doctors,repAreas,records,
    new Map([['north','North'],['south','South']]));
  assert.deepEqual(result.areas.map(x=>[x.areaId,x.done,x.target,x.coverage]),
    [['north',2,4,50],['south',0,4,0]]);
  assert.equal(result.teamTotals.length,1);
  assert.equal(result.teamTotals[0].doctors,1);
  assert.equal(result.teamTotals[0].target,4,
    'Team doctor target must not double when doctor belongs to two areas');
  assert.equal(result.teamTotals[0].done,2);
  assert.equal(result.teamTotals[0].coverage,50);
});

test('historical tours with no persisted visit area cannot be attributed by guesswork',()=>{
  const frequency={items:[{id:'d1',teamId:'t1',teamName:'Team',
    representatives:[{id:'r1'}],grade:'B',target:2,done:1}]};
  const doctors=new Map([['d1',{areaId:'a1',doctorAreas:[{areaId:'a2'}]}]]);
  const result=computeAreaCoverage(frequency,doctors,
    [{repId:'r1',areaId:'a1'},{repId:'r1',areaId:'a2'}],
    [{doctorId:'d1',areaIdAtVisit:null,visit:{teamIdAtVisit:'t1',repId:'r1'}}],
    new Map([['a1','A1'],['a2','A2']]));
  assert.equal(result.unattributedHistoricalVisits,1);
  assert.ok(result.areas.every(a=>a.done===0));
  assert.equal(result.teamTotals[0].done,1,
    'Existing team frequency still includes the historical visit');
});
test('team and individual group keys never share area counts',()=>{
  const frequency={items:[
    {id:'d1',teamId:'t1',teamName:'T1',representatives:[{id:'r1'}],
      grade:'A',target:4,done:1},
    {id:'d1',teamId:'t2',teamName:'T2',representatives:[{id:'r2'}],
      grade:'A',target:4,done:0}
  ]};
  const map=new Map([['d1',{areaId:'area',doctorAreas:[]}]]);
  const result=computeAreaCoverage(frequency,map,
    [{repId:'r1',areaId:'area'},{repId:'r2',areaId:'area'}],
    [{doctorId:'d1',areaIdAtVisit:'area',visit:{teamIdAtVisit:'t1',repId:'r1'}}],
    new Map([['area','Area']]));
  assert.deepEqual(result.areas.map(x=>[x.teamId,x.done]),[['t1',1],['t2',0]]);
});

test('grouped area counts preserve historical null areas, team deduplication and solo visits',()=>{
  const frequency={items:[
    {id:'d1',teamId:'t1',teamName:'Team',representatives:[{id:'r1'},{id:'r2'}],grade:'A',target:4,done:7},
    {id:'d1',teamId:null,teamName:'Solo',representatives:[{id:'r3'}],grade:'A',target:4,done:2}
  ]};
  const doctors=new Map([['d1',{areaId:'north',doctorAreas:[{areaId:'south'}]}]]);
  const repAreas=[{repId:'r1',areaId:'north'},{repId:'r2',areaId:'south'},{repId:'r3',areaId:'north'}];
  const names=new Map([['north','North'],['south','South'],['old','Old area']]);
  const grouped=[
    {doctorId:'d1',areaIdAtVisit:'north',visit:{teamIdAtVisit:'t1',repId:null},count:3},
    {doctorId:'d1',areaIdAtVisit:'old',visit:{teamIdAtVisit:'t1',repId:null},count:2},
    {doctorId:'d1',areaIdAtVisit:null,visit:{teamIdAtVisit:'t1',repId:null},count:2},
    {doctorId:'d1',areaIdAtVisit:'north',visit:{teamIdAtVisit:null,repId:'r3'},count:2}
  ];
  const expanded=grouped.flatMap(({count,...row})=>Array.from({length:count},()=>row));
  const result=computeAreaCoverage(frequency,doctors,repAreas,grouped,names);
  assert.deepEqual(result,computeAreaCoverage(frequency,doctors,repAreas,expanded,names));
  assert.equal(result.unattributedHistoricalVisits,2);
  assert.equal(result.teamTotals.find(t=>t.teamId==='t1').done,4);
  assert.equal(result.areas.find(a=>a.areaId==='old').done,2);
});
test('grouped area reader preserves the raw record cap, and skips empty scope',async()=>{
  const {readAreaVisitCounts}=require('../src/area-coverage-service');
  const scope={companyId:'c',doctorIds:['d'],teamIds:['t'],soloIds:[],from:new Date(0),to:new Date(1)};
  const db={$queryRaw:async()=>[{doctorId:'d',areaIdAtVisit:null,teamIdAtVisit:'t',repId:null,count:100001n}]};
  await assert.rejects(readAreaVisitCounts(db,scope),{status:413});
  assert.deepEqual(await readAreaVisitCounts({$queryRaw(){throw Error('must not query');}},{...scope,doctorIds:[]}),[]);
});
