'use strict';
const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const {setTimeout:sleep}=require('node:timers/promises');

// Fixed, paced traffic instead of a tight request loop. Each virtual user
// has at most one outstanding request; missed slots are never replayed.
async function runPacedSoak({server,sessions,request,endpoints}){
  assert.equal(sessions.length,250);
  const windowMs=30000,intervalMs=2000,windows=3;
  const expected=sessions.length*(windowMs/intervalMs);
  const results=[];
  for(let w=0;w<windows;w++){
    await server.start();
    const started=performance.now(),deadline=started+windowMs;
    const samples=(await Promise.all(sessions.map(async(session,index)=>{
      const rows=[];
      const offset=Math.floor(index*intervalMs/sessions.length);
      for(let slot=0;slot<windowMs/intervalMs;slot++){
        const scheduled=started+offset+slot*intervalMs;
        const now=performance.now();
        if(now>=scheduled+intervalMs)continue;
        if(scheduled>now)await sleep(scheduled-now);
        if(performance.now()>=deadline)break;
        rows.push(await request(index+slot+w*15,session));
      }
      return rows;
    }))).flat();
    // Complete the observation window even when final staggered requests
    // finish early. Late requests are allowed to drain before collecting IPC.
    if(performance.now()<deadline)await sleep(deadline-performance.now());
    const elapsed=performance.now()-started;
    const metrics=await server.finish();
    const timings=samples.map(row=>row.ms).sort((a,b)=>a-b);
    const percentile=p=>timings.length?Number(timings[Math.ceil(p*timings.length)-1].toFixed(1)):null;
    const failures=samples.filter(row=>!row.valid).length;
    const result={window:w+1,concurrentUsers:sessions.length,
      elapsedMs:Number(elapsed.toFixed(1)),scheduledRequests:expected,
      requests:samples.length,missedSlots:expected-samples.length,failed:failures,
      p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99),
      requestsPerSecond:Number((samples.length*1000/elapsed).toFixed(1)),
      ...metrics,perEndpoint:endpoints.map(path=>{
        const rows=samples.filter(row=>row.path===path);
        const ms=rows.map(row=>row.ms).sort((a,b)=>a-b);
        return {path,requests:rows.length,failed:rows.filter(row=>!row.valid).length,
          p95Ms:ms.length?Number(ms[Math.ceil(.95*ms.length)-1].toFixed(1)):null};
      })};
    results.push(result);
    console.log('MANDOB_PACED_SOAK_WINDOW '+JSON.stringify(result));
    assert.equal(failures,0,'Paced workload returned an error or invalid payload');
    assert.ok(samples.length>=expected*.9,'Paced workload missed too many scheduled requests');
    assert.equal(metrics.apiRequestMetrics?.completed,samples.length,'API request count mismatch');
    assert.equal(metrics.apiRequestMetrics?.aborted,0);
    assert.equal(metrics.apiRequestMetrics?.limited,0);
  }
  console.log('MANDOB_PACED_SOAK_SUMMARY '+JSON.stringify({
    durationSeconds:windows*windowMs/1000,users:sessions.length,
    requests:results.reduce((n,r)=>n+r.requests,0),failed:results.reduce((n,r)=>n+r.failed,0),
    missedSlots:results.reduce((n,r)=>n+r.missedSlots,0),
    windowP95Ms:results.map(r=>r.p95Ms),apiRssMiB:results.map(r=>r.apiRssMiB),
    apiCpuPercent:results.map(r=>r.apiProcessCpuPercent)
  }));
  return results;
}
module.exports={runPacedSoak};
