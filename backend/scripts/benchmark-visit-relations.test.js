'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const {protectTestEnvironment}=require('../test-v2/test-database-guard');

test('compare Prisma query and join relation strategies on the same isolated fixtures', {
  timeout:180000
},async()=>{
  // The preview client is generated only in the dedicated CI checkout.
  if(process.env.GITHUB_ACTIONS!=='true'||process.env.RUN_VISIT_RELATION_BENCHMARK!=='1'||
     process.env.RUN_DB_TESTS!=='1')throw Error('Use the isolated visit benchmark workflow');
  protectTestEnvironment();
  const {prisma,visitScope}=require('../src/auth');
  const {visitHistorySelect,listVisit}=require('../src/visit-service');
  const companies=[];
  const date=new Date('2026-10-01T00:00:00Z');
  async function seed(size){
    const tag=randomUUID();
    const company=await prisma.company.create({data:{name:'Relation benchmark '+tag}});
    companies.push(company.id);
    const companyId=company.id;
    const team=await prisma.team.create({data:{companyId,name:'Benchmark team'}});
    const area=await prisma.area.create({data:{companyId,name:'Benchmark area'}});
    const rep=await prisma.user.create({data:{companyId,teamId:team.id,role:'REP',name:'Benchmark rep',
      username:'relation-'+tag,passwordHash:'NO_LOGIN_FIXTURE'}});
    const doctors=Array.from({length:36},(_,i)=>({id:randomUUID(),companyId,areaId:area.id,name:'Doctor '+i,specialty:'Cardiology'}));
    const pharmacies=Array.from({length:36},(_,i)=>({id:randomUUID(),companyId,areaId:area.id,name:'Pharmacy '+i}));
    const hospitals=Array.from({length:36},(_,i)=>({id:randomUUID(),companyId,areaId:area.id,name:'Hospital '+i}));
    const products=Array.from({length:3},(_,i)=>({id:randomUUID(),companyId,name:'Product '+i}));
    await prisma.doctor.createMany({data:doctors});
    await prisma.pharmacy.createMany({data:pharmacies});
    await prisma.hospital.createMany({data:hospitals});
    await prisma.product.createMany({data:products});
    const visits=Array.from({length:size},(_,i)=>({id:randomUUID(),clientVisitId:randomUUID(),
      companyId,repId:rep.id,teamIdAtVisit:team.id,type:['DOCTOR','PHARMACY','HOSPITAL'][i%3],
      visitDate:date,createdAt:new Date(date.getTime()+i*1000),latitude:36,longitude:37,
      locationAccuracy:20,locationCapturedAt:date}));
    await prisma.visit.createMany({data:visits});
    await prisma.visitTarget.createMany({data:visits.flatMap((v,i)=>Array.from({length:3},(_,j)=>{
      const k=(i+j)%36;
      const link=v.type==='DOCTOR'?{doctorId:doctors[k].id}:
        v.type==='PHARMACY'?{pharmacyId:pharmacies[k].id}:{hospitalId:hospitals[k].id};
      return {visitId:v.id,...link,areaIdAtVisit:area.id,
        ...(i%5===0?{}:{sampleQuantities:j===0?[{productId:products[0].id,quantity:2}]:[]})};
    }))});
    await prisma.visitProduct.createMany({data:visits.flatMap(v=>products.slice(0,2).map(p=>({
      visitId:v.id,productId:p.id,quantity:2
    })))});
    return {companyId,teamId:team.id,repId:rep.id};
  }
  function canonical(rows){
    return rows.map(listVisit).map(row=>({...row,
      targets:row.targets.slice().sort((a,b)=>a.id.localeCompare(b.id)),
      products:row.products.slice().sort((a,b)=>a.id.localeCompare(b.id))
    }));
  }
  function quantile(values,p){
    const ordered=values.slice().sort((a,b)=>a-b);
    return Number(ordered[Math.ceil(ordered.length*p)-1].toFixed(2));
  }
  try{
    const fixture=await seed(1200),foreign=await seed(12);
    const scope=visitScope({role:'COMPANY_ADMIN',companyId:fixture.companyId});
    const foreignScope=visitScope({role:'COMPANY_ADMIN',companyId:foreign.companyId});
    const orderBy=[{visitDate:'desc'},{createdAt:'desc'},{id:'desc'}];
    const query=(strategy,where,skip=0,take=20)=>prisma.visit.findMany({
      relationLoadStrategy:strategy,where,skip,take,orderBy,select:visitHistorySelect
    });
    for(const where of [scope,foreignScope,
      visitScope({role:'TEAM_MANAGER',companyId:fixture.companyId,teamId:fixture.teamId}),
      visitScope({role:'REP',companyId:fixture.companyId,id:fixture.repId}),
      {...scope,repId:foreign.repId},{...scope,type:'HOSPITAL'}]){
      for(const skip of [0,7]){
        const standard=await query('query',where,skip);
        const joined=await query('join',where,skip);
        assert.deepEqual(canonical(joined),canonical(standard));
        assert.ok(joined.every(v=>v.repId!==foreign.repId)||where===foreignScope);
      }
    }
    assert.equal((await query('join',{...scope,repId:foreign.repId})).length,0);
    // Warm both strategies before collecting balanced alternating batches.
    for(const strategy of ['query','join'])
      await Promise.all(Array.from({length:10},(_,i)=>query(strategy,scope,i*20)));
    for(const concurrency of [1,20,50]){
      const results={query:{latencies:[],elapsedMs:0},join:{latencies:[],elapsedMs:0}};
      for(let repeat=0;repeat<6;repeat++){
        for(const strategy of repeat%2?['join','query']:['query','join']){
          const started=performance.now();
          const times=await Promise.all(Array.from({length:concurrency},async(_,i)=>{
            const begin=performance.now();
            const rows=await query(strategy,scope,((i+repeat*7)%50)*20);
            assert.equal(rows.length,20);
            assert.ok(rows.every(v=>v.repId===fixture.repId));
            return performance.now()-begin;
          }));
          results[strategy].elapsedMs+=performance.now()-started;
          results[strategy].latencies.push(...times);
        }
      }
      const summary=Object.fromEntries(Object.entries(results).map(([strategy,v])=>[strategy,{
        requests:v.latencies.length,p50Ms:quantile(v.latencies,.5),p95Ms:quantile(v.latencies,.95),
        requestsPerSecond:Number((v.latencies.length*1000/v.elapsedMs).toFixed(1))
      }]));
      console.log('MANDOB_VISIT_RELATION_BENCHMARK '+JSON.stringify({concurrency,...summary}));
    }
    console.log('MANDOB_VISIT_RELATION_PARITY passed');
  }finally{
    for(const companyId of companies.reverse()){
      // Delete owned fixtures only; never use an unscoped delete.
      const where={companyId};
      await prisma.visit.deleteMany({where});
      await prisma.user.deleteMany({where});
      await prisma.doctor.deleteMany({where});
      await prisma.pharmacy.deleteMany({where});
      await prisma.hospital.deleteMany({where});
      await prisma.product.deleteMany({where});
      await prisma.area.deleteMany({where});
      await prisma.team.deleteMany({where});
      await prisma.company.delete({where:{id:companyId}});
    }
    await prisma.$disconnect();
  }
});
