const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const os=require('node:os');
const path=require('node:path');
const {hashPassword,hashPasswordAsync,verifyPassword,verifyPasswordAsync,scope,validateLocation,asDate,safeInt,
  parseMaxGpsAccuracy}=require('../src/auth');

const authPath=path.resolve(__dirname,'../src/auth.js');
function runGpsChild(envValue,accuracy){
  const env={...process.env};
  if(envValue===undefined)delete env.MAX_GPS_ACCURACY_METERS;
  else env.MAX_GPS_ACCURACY_METERS=String(envValue);
  const script=`const {validateLocation}=require(${JSON.stringify(authPath)});`+
    `const now=new Date('2026-01-01T12:00:00.000Z');`+
    `try{validateLocation({latitude:36,longitude:37,accuracy:${Number(accuracy)},capturedAt:now.toISOString()},now);process.stdout.write('ACCEPT');}`+
    `catch(error){process.stdout.write('REJECT:'+error.message);process.exitCode=2;}`;
  return spawnSync(process.execPath,['-e',script],{cwd:os.tmpdir(),env,encoding:'utf8'});
}

test('passwords are salted and cannot be compared as plaintext',()=>{
  const a=hashPassword('ChangeMeWith12Chars!');
  assert.notEqual(a,hashPassword('ChangeMeWith12Chars!'));
  assert.equal(verifyPassword('ChangeMeWith12Chars!',a),true);
  assert.equal(verifyPassword('invalid',a),false);
});
test('asynchronous password verification preserves the existing scrypt hash format',async()=>{
  const encoded=hashPassword('ChangeMeWith12Chars!');
  assert.equal(await verifyPasswordAsync('ChangeMeWith12Chars!',encoded),true);
  assert.equal(await verifyPasswordAsync('invalid',encoded),false);
  assert.equal(await verifyPasswordAsync('invalid','bad hash'),false);
});
test('asynchronous password creation retains salt, validation and compatibility',async()=>{
  const password='ChangeMeWith12Chars!';
  const a=await hashPasswordAsync(password);
  const b=await hashPasswordAsync(password);
  assert.notEqual(a,b);
  assert.equal(verifyPassword(password,a),true);
  assert.equal(await verifyPasswordAsync(password,b),true);
  await assert.rejects(hashPasswordAsync('short'),{status:400});
  await assert.rejects(hashPasswordAsync('a'.repeat(257)),{status:400});
});
test('password creation bounds concurrent expensive work and releases capacity',async()=>{
  const password='ChangeMeWith12Chars!';
  const first=hashPasswordAsync(password);
  const second=hashPasswordAsync(password);
  try{
    await assert.rejects(hashPasswordAsync(password),{status:503});
  }finally{await Promise.all([first,second]);}
  assert.equal(await verifyPasswordAsync(password,await hashPasswordAsync(password)),true);
});
test('role based filters are scoped to company and team',()=>{
  const rep={id:'r1',companyId:'c1',role:'REP',teamId:'t1'};
  assert.deepEqual(scope(rep),{companyId:'c1',repId:'r1'});
  const mgr={id:'m1',companyId:'c1',role:'TEAM_MANAGER',teamId:'t1'};
  assert.deepEqual(scope(mgr),{companyId:'c1',rep:{teamId:'t1'}});
});
test('GPS location is checked for freshness and accuracy',()=>{
  const now=new Date();
  assert.equal(validateLocation({latitude:36.2,longitude:37.1,accuracy:20,capturedAt:now.toISOString()},now).latitude,36.2);
  assert.throws(()=>validateLocation({latitude:999,longitude:10,accuracy:20,capturedAt:now.toISOString()},now));
  assert.equal(validateLocation({latitude:36,longitude:37,accuracy:500,capturedAt:now.toISOString()},now).accuracy,500);
  assert.throws(()=>validateLocation({latitude:36,longitude:37,accuracy:501,capturedAt:now.toISOString()},now));
});
test('missing MAX_GPS_ACCURACY_METERS uses the 500 meter default',()=>{
  assert.equal(parseMaxGpsAccuracy(undefined),500);
  assert.equal(runGpsChild(undefined,500).status,0);
  assert.notEqual(runGpsChild(undefined,501).status,0);
});
test('MAX_GPS_ACCURACY_METERS changes the accepted GPS threshold',()=>{
  assert.equal(runGpsChild(300,300).status,0);
  assert.notEqual(runGpsChild(300,301).status,0);
  assert.equal(runGpsChild(1000,1000).status,0);
  assert.notEqual(runGpsChild(1000,1001).status,0);
});
test('invalid MAX_GPS_ACCURACY_METERS prevents backend startup',()=>{
  for(const value of ['','0','-1','not-a-number','Infinity']){
    const result=runGpsChild(value,1);
    assert.notEqual(result.status,0,'invalid value should fail: '+value);
    assert.match(result.stderr,/MAX_GPS_ACCURACY_METERS/);
  }
});
test('GPS numeric fields reject null, blanks, booleans and arrays without rejecting real zero coordinates',()=>{
  const capturedAt=new Date().toISOString(),base={latitude:36.2,longitude:37.1,accuracy:25,capturedAt};
  for(const value of [null,'', '  ', false, true, [],[36.2],{}]){
    assert.throws(()=>validateLocation({...base,latitude:value}),undefined,'invalid latitude '+String(value));
    assert.throws(()=>validateLocation({...base,longitude:value}),undefined,'invalid longitude '+String(value));
    assert.throws(()=>validateLocation({...base,accuracy:value}),undefined,'invalid accuracy '+String(value));
  }
  assert.equal(validateLocation({...base,latitude:0,longitude:0}).latitude,0);
  assert.equal(validateLocation({...base,latitude:'0',longitude:'0'}).longitude,0);
  assert.throws(()=>validateLocation({...base,manualCoordinates:true}),
    e=>e.status===400,'GPS rejects unrecognized client payload keys');
});
test('integer validation rejects null and coercion while supporting numeric strings',()=>{
  for(const value of [null,undefined,'', '  ', false, true,[],[2],{}]){
    assert.throws(()=>safeInt(value,'count',0,200));
  }
  assert.equal(safeInt(0,'count',0,200),0);
  assert.equal(safeInt('12','count',0,200),12);
  assert.equal(safeInt(12,'count',0,200),12);
});
test('invalid date values are rejected',()=>{
  assert.throws(()=>asDate('2026-02-31'));
});

const {frequencyGroups,aggregateVisitsByTeam}=require('../src/analytics-service');
const {workingDaysWithin,remainingDays}=require('../src/domain');
const {canReviewLeave}=require('../src/leave-service');

test('team frequency aggregates visits of colleagues once per team and doctor',()=>{
  const reps=[
    {id:'r1',teamId:'t1',name:'Ahmed',team:{name:'A'}},
    {id:'r2',teamId:'t1',name:'Mohammed',team:{name:'A'}},
    {id:'r3',teamId:'t2',name:'Samer',team:{name:'B'}}
  ];
  const groups=frequencyGroups(reps);
  assert.equal(groups.size,2,'Two groups, not three representatives');
  const groupIds=new Map([...groups].flatMap(([key,value])=>value.repIds.map(id=>[id,key])));
  const visits=[
    {doctorId:'doc',visit:{repId:'r1'}},{doctorId:'doc',visit:{repId:'r1'}},
    {doctorId:'doc',visit:{repId:'r2'}},{doctorId:'doc',visit:{repId:'r3'}}
  ];
  const counts=aggregateVisitsByTeam(visits,groupIds);
  assert.equal(counts.get('team:t1:doc'),3,'Colleagues contribute to same frequency');
  assert.equal(counts.get('team:t2:doc'),1,'Different teams are isolated');
});
test('representatives without a team do not share frequency',()=>{
  const groups=frequencyGroups([
    {id:'a',teamId:null,name:'A'},{id:'b',teamId:null,name:'B'}]);
  assert.equal(groups.size,2);
  assert.ok(groups.has('rep:a') && groups.has('rep:b'));
});
test('annual leave respects configured working days and remaining balance',()=>{
  const workingDays=[1,2,3,4,5];
  const monday=new Date('2026-10-19T00:00:00.000Z');
  const tuesday=new Date('2026-10-20T00:00:00.000Z');
  const count=workingDaysWithin('2026-10-19','2026-10-20',workingDays);
  assert.equal(count.get(2026),2);
  const used=[{fromDate:monday,toDate:tuesday}];
  assert.equal(remainingDays(used,{fromDate:new Date('2026-10-21'),toDate:new Date('2026-10-22')},workingDays,3),false);
  assert.equal(remainingDays(used,{fromDate:new Date('2026-10-21'),toDate:new Date('2026-10-22')},workingDays,4),true);
});
test('team manager can review only own team and company',()=>{
  const mgr={role:'TEAM_MANAGER',companyId:'c1',teamId:'t1'};
  assert.equal(canReviewLeave(mgr,{role:'REP',companyId:'c1',teamId:'t1'}),true);
  assert.equal(canReviewLeave(mgr,{role:'REP',companyId:'c1',teamId:'t2'}),false);
  assert.equal(canReviewLeave(mgr,{role:'REP',companyId:'c2',teamId:'t1'}),false);
});

const {visitGroupKey}=require('../src/analytics-service');
const {visitScope}=require('../src/auth');

test('visit-time attribution is independent of representative current membership',()=>{
  const currentMembership=new Map([['rep1','teamNEW']]);
  const formerTour={repId:'rep1',teamIdAtVisit:'teamOLD'};
  const newTour={repId:'rep1',teamIdAtVisit:currentMembership.get('rep1')};
  assert.equal(visitGroupKey(formerTour),'team:teamOLD');
  assert.equal(visitGroupKey(newTour),'team:teamNEW');
});
test('team manager history scoping selects original visit team; leave scope stays unchanged',()=>{
  const user={id:'manager',role:'TEAM_MANAGER',companyId:'company',teamId:'teamOLD'};
  assert.deepEqual(visitScope(user),{companyId:'company',teamIdAtVisit:'teamOLD'});
  assert.deepEqual(scope(user),{companyId:'company',rep:{teamId:'teamOLD'}});
});

test('unassigned team manager receives a complete empty Frequency response',async()=>{
  const {getFrequency}=require('../src/analytics-service');
  const report=await getFrequency({id:'manager',role:'TEAM_MANAGER',companyId:'company',teamId:null});
  assert.deepEqual(report,{items:[],completed:0,total:0,
    personalItems:[],personalCompleted:0,personalTotal:0});
});
