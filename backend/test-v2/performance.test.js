'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,randomBytes,createHash}=require('node:crypto');
const {once}=require('node:events');
const {performance,monitorEventLoopDelay}=require('node:perf_hooks');

test('synthetic PostgreSQL visit, leave and frequency performance smoke',{
  skip:process.env.RUN_PERF_TESTS!=='1',timeout:process.env.RUN_SOAK_TESTS==='1'?300000:180000
},async()=>{
  // All synthetic fixtures, including non-HTTP performance tests, must
  // never create or delete data in a production or remote database.
  const db=new URL(process.env.DATABASE_URL||'');
  assert.ok(['postgresql:','postgres:'].includes(db.protocol));
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(db.hostname),
    'Performance testing is restricted to loopback PostgreSQL');
  assert.equal(db.pathname,'/mandob_test','Performance testing requires mandob_test');
  assert.notEqual(process.env.NODE_ENV,'production');
  const {prisma}=require('../src/auth');
  const {getFrequency}=require('../src/analytics-service');
  const seed=randomUUID().slice(0,10),stats={};
  let company=null;
  const measure=async(label,fn)=>{
    const start=performance.now();
    const value=await fn();
    stats[label]=Number((performance.now()-start).toFixed(1));
    return value;
  };
  try{
    company=await prisma.company.create({data:{name:'Perf fixture '+seed,
      settings:{create:{cycleStart:new Date('2026-01-01T00:00:00.000Z'),
        cycleEnd:new Date('2026-12-31T00:00:00.000Z')}}}});
    const team=await prisma.team.create({data:{companyId:company.id,name:'Perf team',
      specialties:{create:[{specialty:'Cardiology'}]}}});
    const area=await prisma.area.create({data:{companyId:company.id,name:'Perf area'}});
    const rep=await prisma.user.create({data:{companyId:company.id,name:'Perf rep',
      username:'perf-rep-'+seed,role:'REP',passwordHash:'BENCHMARK_NO_LOGIN',
      teamId:team.id,repAreas:{create:{areaId:area.id}}}});
    const admin=await prisma.user.create({data:{companyId:company.id,name:'Perf admin',
      username:'perf-admin-'+seed,role:'COMPANY_ADMIN',passwordHash:'BENCHMARK_NO_LOGIN'}});
    const {getRepPlan}=require('../src/routes/rep-workspace');
    const planProducts=Array.from({length:50},(_,i)=>({
      id:randomUUID(),companyId:company.id,name:'Synthetic plan product '+i,active:i<40
    }));
    await prisma.product.createMany({data:planProducts});
    await prisma.teamProduct.createMany({data:planProducts.map(p=>({teamId:team.id,productId:p.id}))});
    const fullPlan=()=>getRepPlan(rep),homePlan=()=>getRepPlan(rep,{home:true});
    const fullPlanResult=await fullPlan(),compactPlanResult=await homePlan();
    assert.equal(fullPlanResult.products.length,40);
    assert.deepEqual(compactPlanResult,{dailyTarget:fullPlanResult.dailyTarget,productCount:fullPlanResult.products.length});
    const planTimings={full:[],home:[]};
    for(let i=0;i<8;i++){
      for(const [key,read] of i%2?[['home',homePlan],['full',fullPlan]]:[['full',fullPlan],['home',homePlan]]){
        const started=performance.now();
        await read();
        planTimings[key].push(performance.now()-started);
      }
    }
    const planMedian=values=>{const sorted=values.slice().sort((a,b)=>a-b);
      return Number(((sorted[3]+sorted[4])/2).toFixed(2));};
    console.log('MANDOB_REP_PLAN_HOME '+JSON.stringify({
      fullMedianMs:planMedian(planTimings.full),homeMedianMs:planMedian(planTimings.home),
      fullBytes:Buffer.byteLength(JSON.stringify(fullPlanResult)),homeBytes:Buffer.byteLength(JSON.stringify(compactPlanResult))
    }));
    const doctors=Array.from({length:800},(_,i)=>({
      id:randomUUID(),companyId:company.id,areaId:area.id,
      name:'Benchmark Doctor '+i,specialty:'Cardiology',grade:'A',active:true
    }));
    await measure('seedDoctorsMs',()=>prisma.doctor.createMany({data:doctors}));
    const referenceDate=new Date('2026-10-01T00:00:00.000Z');
    const visits=Array.from({length:2400},(_,i)=>({
      id:randomUUID(),clientVisitId:randomUUID(),companyId:company.id,
      repId:rep.id,teamIdAtVisit:team.id,type:'DOCTOR',visitDate:referenceDate,
      latitude:36.2,longitude:37.1,locationAccuracy:20,
      locationCapturedAt:referenceDate,
      createdAt:new Date(referenceDate.getTime()+i*1000)
    }));
    await measure('seedVisitsMs',()=>prisma.visit.createMany({data:visits}));
    await measure('seedTargetsMs',()=>prisma.visitTarget.createMany({
      data:visits.map((v,i)=>({visitId:v.id,doctorId:doctors[i%doctors.length].id,
        areaIdAtVisit:i%2===0?area.id:null}))
    }));
    const statuses=['REJECTED','PENDING','APPROVED'];
    const leaves=Array.from({length:1500},(_,i)=>{
      const date=new Date(Date.UTC(2026,0,1+(i%320)));
      return {id:randomUUID(),companyId:company.id,repId:rep.id,
        type:'اختبار أداء',fromDate:date,toDate:date,status:statuses[i%3]}
    });
    await measure('seedLeavesMs',()=>prisma.leaveRequest.createMany({data:leaves}));
    const history=await measure('visitHistoryMs',()=>prisma.visit.findMany({
      where:{companyId:company.id,teamIdAtVisit:team.id},
      orderBy:[{visitDate:'desc'},{createdAt:'desc'},{id:'desc'}],take:100
    }));
    assert.equal(history.length,100);
    // Compare the old full relation load with the narrowed read projection on
    // the same real synthetic rows, including the serialized public contract.
    const {include:fullVisitInclude,visitHistorySelect,listVisit}=require('../src/visit-service');
    const historyQuery={where:{companyId:company.id,teamIdAtVisit:team.id},
      orderBy:[{visitDate:'desc'},{createdAt:'desc'},{id:'desc'}],take:100};
    const fullHistory=await measure('fullVisitHistoryMs',()=>prisma.visit.findMany({
      ...historyQuery,include:fullVisitInclude
    }));
    const selectedHistory=await measure('selectedVisitHistoryMs',()=>prisma.visit.findMany({
      ...historyQuery,select:visitHistorySelect
    }));
    assert.deepEqual(selectedHistory.map(listVisit),fullHistory.map(listVisit));
    console.log('MANDOB_VISIT_PROJECTION '+JSON.stringify({
      rows:selectedHistory.length,
      oldSerializedBytes:Buffer.byteLength(JSON.stringify(fullHistory)),
      selectedSerializedBytes:Buffer.byteLength(JSON.stringify(selectedHistory))
    }));
    // Inspect the actual PostgreSQL plan on synthetic fixture data only.
    // Report node types and timings, never SQL parameters or customer data.
    const explained=await prisma.$queryRaw`
      EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
      SELECT "id" FROM "Visit"
      WHERE "companyId"=${company.id} AND "teamIdAtVisit"=${team.id}
      ORDER BY "visitDate" DESC,"createdAt" DESC,"id" DESC LIMIT 100
    `;
    const planDocument=explained[0]['QUERY PLAN'];
    const plan=(typeof planDocument==='string'?JSON.parse(planDocument):planDocument)[0];
    const nodeTypes=[];
    function collect(node){
      nodeTypes.push(node['Node Type']);
      for(const child of node.Plans||[])collect(child);
    }
    collect(plan.Plan);
    console.log('MANDOB_EXPLAIN '+JSON.stringify({query:'visit-history',nodeTypes,
      executionMs:plan['Execution Time'],actualRows:plan.Plan['Actual Rows']}));
    assert.equal(plan.Plan['Actual Rows'],100);
    const leaveHistory=await measure('leaveHistoryMs',()=>prisma.leaveRequest.findMany({
      where:{companyId:company.id,repId:rep.id},
      orderBy:[{createdAt:'desc'},{id:'desc'}],take:200
    }));
    assert.equal(leaveHistory.length,200);
    const overlap=await measure('leaveOverlapMs',()=>prisma.leaveRequest.findFirst({
      where:{repId:rep.id,status:{in:['PENDING','APPROVED']},
        fromDate:{lte:new Date('2026-08-01T00:00:00.000Z')},
        toDate:{gte:new Date('2026-08-01T00:00:00.000Z')}},
      select:{id:true}
    }));
    assert.ok(overlap,'Expected an active leave overlap in seeded records');
    const {getDashboard}=require('../src/dashboard-service');
    const oldDashboard=()=>getDashboard(admin,{compactCompany:false});
    const newDashboard=()=>getDashboard(admin);
    const expectedDashboard=await oldDashboard();
    assert.deepEqual(await newDashboard(),expectedDashboard);
    assert.equal(expectedDashboard.visits,visits.length);
    assert.equal(expectedDashboard.doctors,doctors.length);
    const dashboardTimes={old:[],compact:[]};
    for(let i=0;i<8;i++){
      for(const [key,read] of i%2?[['compact',newDashboard],['old',oldDashboard]]:[['old',oldDashboard],['compact',newDashboard]]){
        const started=performance.now();
        const result=await read();
        assert.deepEqual(result,expectedDashboard);
        dashboardTimes[key].push(performance.now()-started);
      }
    }
    const dashboardMedian=values=>{const sorted=values.slice().sort((a,b)=>a-b);
      return Number(((sorted[3]+sorted[4])/2).toFixed(2));};
    console.log('MANDOB_DASHBOARD_COUNTS '+JSON.stringify({
      oldMedianMs:dashboardMedian(dashboardTimes.old),compactMedianMs:dashboardMedian(dashboardTimes.compact)
    }));
    const frequency=await measure('frequencyMs',()=>getFrequency(admin));
    assert.equal(frequency.items.length,doctors.length);
    assert.equal(frequency.items.reduce((n,x)=>n+x.done,0),visits.length);
    const {readFrequencyVisitRows}=require('../src/analytics-service');
    const oldFrequency=()=>getFrequency(admin,{},readFrequencyVisitRows);
    const newFrequency=()=>getFrequency(admin);
    const normalizeFrequency=result=>({...result,items:result.items.slice().sort((a,b)=>
      String(a.teamId).localeCompare(String(b.teamId))||a.id.localeCompare(b.id))});
    assert.deepEqual(normalizeFrequency(frequency),normalizeFrequency(await oldFrequency()));
    const frequencyTimings={old:[],grouped:[]};
    for(let i=0;i<6;i++){
      for(const [key,read] of i%2?[['grouped',newFrequency],['old',oldFrequency]]:[['old',oldFrequency],['grouped',newFrequency]]){
        const started=performance.now();
        const result=await read();
        assert.deepEqual(normalizeFrequency(result),normalizeFrequency(frequency));
        frequencyTimings[key].push(performance.now()-started);
      }
    }
    const freqMedian=values=>{const sorted=values.slice().sort((a,b)=>a-b);
      return Number(((sorted[2]+sorted[3])/2).toFixed(2));};
    console.log('MANDOB_FREQUENCY_GROUPING '+JSON.stringify({
      visits:visits.length,doctors:doctors.length,
      oldMedianMs:freqMedian(frequencyTimings.old),groupedMedianMs:freqMedian(frequencyTimings.grouped)
    }));
    const {readAreaVisitCounts,computeAreaCoverage}=require('../src/area-coverage-service');
    const areaScope={companyId:company.id,doctorIds:doctors.map(d=>d.id),
      teamIds:[team.id],soloIds:[],from:new Date(frequency.periodStart),to:new Date(frequency.periodEnd)};
    async function oldAreaRows(){
      const records=[];
      let cursor;
      for(;;){
        const page=await prisma.visitTarget.findMany({where:{doctorId:{in:areaScope.doctorIds},
          visit:{companyId:company.id,type:'DOCTOR',teamIdAtVisit:team.id,
            visitDate:{gte:areaScope.from,lte:areaScope.to}}},
          select:{id:true,doctorId:true,areaIdAtVisit:true,visit:{select:{repId:true,teamIdAtVisit:true}}},
          orderBy:{id:'asc'},take:500,...(cursor?{cursor:{id:cursor},skip:1}:{})});
        records.push(...page);
        if(page.length<500)return records;
        cursor=page.at(-1).id;
      }
    }
    const groupedAreaRows=()=>readAreaVisitCounts(prisma,areaScope);
    const rawArea=await oldAreaRows(),groupedArea=await groupedAreaRows();
    assert.equal(rawArea.length,visits.length);
    assert.equal(groupedArea.reduce((n,r)=>n+r.count,0),rawArea.length);
    const doctorMap=new Map(doctors.map(d=>[d.id,{areaId:area.id,doctorAreas:[]}]));
    const summarize=rows=>computeAreaCoverage(frequency,doctorMap,
      [{repId:rep.id,areaId:area.id}],rows,new Map([[area.id,area.name]]));
    assert.deepEqual(summarize(groupedArea),summarize(rawArea));
    const areaTimings={raw:[],grouped:[]};
    for(let i=0;i<6;i++){
      for(const [key,read] of i%2?[['grouped',groupedAreaRows],['raw',oldAreaRows]]:[['raw',oldAreaRows],['grouped',groupedAreaRows]]){
        const start=performance.now();await read();areaTimings[key].push(performance.now()-start);
      }
    }
    const areaMedian=values=>{const sorted=values.slice().sort((a,b)=>a-b);
      return Number(((sorted[2]+sorted[3])/2).toFixed(2));};
    console.log('MANDOB_AREA_GROUPING '+JSON.stringify({
      rawRows:rawArea.length,groupedRows:groupedArea.length,
      rawMedianMs:areaMedian(areaTimings.raw),groupedMedianMs:areaMedian(areaTimings.grouped)
    }));
    // Compare the exact weekly-home target count with a complete report,
    // alternating both paths on the same fixtures after warmup.
    const {calculateRepReport,countRepReportTargets}=require('../src/rep-report-service');
    const window={from:'2026-10-01',to:'2026-10-07'};
    const fullReport=()=>calculateRepReport(rep,window);
    const targetCount=()=>countRepReportTargets(rep,window);
    const full=await fullReport(),light=await targetCount();
    assert.equal(light.totalTargets,visits.length);
    assert.equal(light.totalTargets,full.totalTargets);
    const times={full:[],light:[]};
    for(let i=0;i<8;i++){
      for(const [key,read] of i%2?[['light',targetCount],['full',fullReport]]:[['full',fullReport],['light',targetCount]]){
        const started=performance.now(),result=await read();
        assert.equal(result.totalTargets,full.totalTargets);
        times[key].push(performance.now()-started);
      }
    }
    const median=values=>{const sorted=values.slice().sort((a,b)=>a-b);
      return Number(((sorted[3]+sorted[4])/2).toFixed(2));};
    console.log('MANDOB_REP_HOME_COUNT '+JSON.stringify({
      fullMedianMs:median(times.full),lightMedianMs:median(times.light),
      fullBytes:Buffer.byteLength(JSON.stringify(full)),lightBytes:Buffer.byteLength(JSON.stringify(light))
    }));
    if(process.env.RUN_LOAD_TESTS==='1'){
      // Reuse only this isolated synthetic admin; measure simultaneous
      // authenticated read requests, not a claim about distinct real users.
      const isolated=process.env.RUN_ISOLATED_LOAD_TESTS==='1';
      const soak=process.env.RUN_SOAK_TESTS==='1';
      if(soak&&(!isolated||process.env.RUN_SUSTAINED_LOAD_TESTS!=='1'))
        throw Error('Soak testing requires isolated API and distinct synthetic users');
      const token=randomBytes(32).toString('hex');
      await prisma.authSession.create({data:{
        tokenHash:createHash('sha256').update(token).digest('hex'),
        userId:admin.id,expiresAt:new Date(Date.now()+10*60*1000)
      }});
      // Real authentication middleware must never put the password hash
      // into request context; retain fresh per-request role/team validation.
      const {authenticate}=require('../src/auth');
      const requestContext={headers:{cookie:'mandob_session='+token}};
      await new Promise((resolve,reject)=>authenticate(requestContext,{},error=>error?reject(error):resolve()));
      assert.equal(requestContext.user.id,admin.id);
      assert.equal(Object.hasOwn(requestContext.user,'passwordHash'),false);
      let server,isolatedServer;
      if(isolated){
        isolatedServer=await require('./isolated-load-server').launchIsolatedLoadServer();
      }else{
        const {app}=require('../src/app');
        server=app.listen(0,'127.0.0.1');
        await once(server,'listening');
      }
      const base=isolatedServer?.base||'http://127.0.0.1:'+server.address().port;
      const endpoints=['/api/me','/api/visits?limit=20&offset=0',
        '/api/leaves?limit=20&offset=0','/api/dashboard'];
      async function request(index,session={token,userId:admin.id}){
        const path=endpoints[index%endpoints.length],started=performance.now();
        try{
          const response=await fetch(base+path,{
            headers:{Cookie:'mandob_session='+session.token},signal:AbortSignal.timeout(30000)
          });
          const body=await response.json();
          const valid=response.status===200&&(path==='/api/me'?body?.user?.id===session.userId:
            path.startsWith('/api/visits')||path.startsWith('/api/leaves')?
              Array.isArray(body)&&body.length===20:
              typeof body?.visits==='number');
          return {path,status:response.status,valid,ms:performance.now()-started};
        }catch{
          return {path,status:0,valid:false,ms:performance.now()-started};
        }
      }
      try{
        const warmup=await Promise.all(endpoints.map((_,index)=>request(index)));
        assert.ok(warmup.every(row=>row.valid),'Authenticated warmup must succeed');
        const stages=[];
        for(const concurrency of soak?[]:[10,25,50,100]){
          const started=performance.now();
          const samples=await Promise.all(Array.from({length:concurrency},(_,index)=>request(index)));
          const elapsed=performance.now()-started;
          const durations=samples.map(row=>row.ms).sort((a,b)=>a-b);
          const percentile=p=>Number(durations[Math.ceil(p*durations.length)-1].toFixed(1));
          const statusCounts={};
          for(const row of samples)statusCounts[row.status]=(statusCounts[row.status]||0)+1;
          const failed=samples.filter(row=>!row.valid).length;
          const stage={concurrency,requests:samples.length,failed,statusCounts,
            p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99),
            requestsPerSecond:Number((samples.length*1000/elapsed).toFixed(1)),
            rssMiB:Number((process.memoryUsage().rss/1048576).toFixed(1))};
          stages.push(stage);
          console.log('MANDOB_HTTP_LOAD '+JSON.stringify(stage));
          assert.equal(failed,0,'Read burst returned errors at concurrency '+concurrency);
        }
        assert.equal(stages.length,soak?0:4);
        if(process.env.RUN_SUSTAINED_LOAD_TESTS==='1'){
          // Distinct synthetic users and sessions. No passwords are usable and
          // only read endpoints are exercised. Each virtual user has at most
          // one request outstanding and at most twenty requests per stage.
          const users=Array.from({length:250},(_,i)=>({
            id:randomUUID(),companyId:company.id,name:'Synthetic admin '+i,
            username:'perf-vu-'+seed+'-'+i,role:'COMPANY_ADMIN',
            passwordHash:'BENCHMARK_NO_LOGIN'
          }));
          await prisma.user.createMany({data:users});
          const sessions=users.map(user=>({userId:user.id,token:randomBytes(32).toString('hex')}));
          await prisma.authSession.createMany({data:sessions.map(session=>({
            userId:session.userId,tokenHash:createHash('sha256').update(session.token).digest('hex'),
            expiresAt:new Date(Date.now()+10*60*1000)
          }))});
          const results=[];
          try{
            if(soak){
              await require('./paced-load-soak').runPacedSoak({server:isolatedServer,sessions,request,endpoints});
            }else{
            for(const concurrentUsers of [50,100,250]){
              if(isolatedServer)await isolatedServer.start();
              const started=performance.now(),deadline=started+5000;
              const cpuStart=process.cpuUsage();
              const lag=monitorEventLoopDelay({resolution:20});
              lag.enable();
              const samples=(await Promise.all(sessions.slice(0,concurrentUsers).map(async(session,index)=>{
                const rows=[];
                for(let n=0;n<20&&(n===0||performance.now()<deadline);n++)
                  rows.push(await request(index+n,session));
                return rows;
              }))).flat();
              lag.disable();
              const elapsed=performance.now()-started,cpu=process.cpuUsage(cpuStart);
              const apiMetrics=isolatedServer?await isolatedServer.finish():null;
              const perEndpoint=endpoints.map(path=>{
                const rows=samples.filter(row=>row.path===path);
                const ms=rows.map(row=>row.ms).sort((a,b)=>a-b);
                const p95=ms.length?Number(ms[Math.ceil(.95*ms.length)-1].toFixed(1)):null;
                return {path,requests:rows.length,failed:rows.filter(row=>!row.valid).length,p95Ms:p95};
              });
              const durations=samples.map(row=>row.ms).sort((a,b)=>a-b);
              const percentile=p=>Number(durations[Math.ceil(p*durations.length)-1].toFixed(1));
              const statusCounts={};
              for(const row of samples)statusCounts[row.status]=(statusCounts[row.status]||0)+1;
              const failed=samples.filter(row=>!row.valid).length;
              const result={concurrentUsers,requests:samples.length,failed,statusCounts,
                elapsedMs:Number(elapsed.toFixed(1)),p50Ms:percentile(.5),
                p95Ms:percentile(.95),p99Ms:percentile(.99),
                requestsPerSecond:Number((samples.length*1000/elapsed).toFixed(1)),
                rssMiB:Number((process.memoryUsage().rss/1048576).toFixed(1)),
                ...(isolated?{clientProcessCpuPercent:Number(((cpu.user+cpu.system)/1000/elapsed*100).toFixed(1)),
                  clientEventLoopP95Ms:Number((lag.percentile(95)/1e6).toFixed(1)),...apiMetrics}:
                  {combinedProcessCpuPercent:Number(((cpu.user+cpu.system)/1000/elapsed*100).toFixed(1)),
                    eventLoopP95Ms:Number((lag.percentile(95)/1e6).toFixed(1))}),
                perEndpoint};
              assert.equal(perEndpoint.reduce((n,row)=>n+row.requests,0),samples.length);
              assert.equal(perEndpoint.reduce((n,row)=>n+row.failed,0),failed);
              results.push(result);
              console.log((isolated?'MANDOB_ISOLATED_MULTI_USER_LOAD ':'MANDOB_MULTI_USER_LOAD ')+JSON.stringify(result));
              // Report overload, but fail any cross-user or invalid success.
              assert.ok(samples.every(row=>row.status!==200||row.valid),
                'A successful response did not match its authenticated user or expected shape');
            }
            assert.equal(results.length,3);
            // Capacity is observational; require at least the 50-user stage
            // to complete without errors as a regression smoke threshold.
            assert.equal(results[0].failed,0,'50-user read scenario returned errors');
            }
          }finally{
            await prisma.authSession.deleteMany({where:{userId:{in:users.map(user=>user.id)}}});
          }
        }
      }finally{
        if(isolatedServer)await isolatedServer.stop();
        else await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});
        await prisma.authSession.deleteMany({where:{userId:admin.id}});
      }
    }
    // Observational timings, not flaky time-based pass/fail assertions.
    console.log('MANDOB_PERF_SMOKE '+JSON.stringify({
      rows:{doctors:doctors.length,visits:visits.length,leaves:leaves.length},
      timingsMs:stats
    }));
  } finally{
    if(company){
      const where={companyId:company.id};
      await prisma.visitTarget.deleteMany({where:{visit:where}});
      await prisma.visit.deleteMany({where});
      await prisma.leaveRequest.deleteMany({where});
      await prisma.doctorVisitGoal.deleteMany({where});
      await prisma.repArea.deleteMany({where:{rep:{companyId:company.id}}});
      await prisma.user.deleteMany({where});
      await prisma.doctor.deleteMany({where});
      await prisma.pharmacy.deleteMany({where});
      await prisma.hospital.deleteMany({where});
      await prisma.area.deleteMany({where});
      await prisma.team.deleteMany({where});
      await prisma.product.deleteMany({where});
      await prisma.auditLog.deleteMany({where});
      await prisma.company.delete({where:{id:company.id}});
    }
    await prisma.$disconnect();
  }
});
