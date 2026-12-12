'use strict';
const {performance}=require('node:perf_hooks');
const {randomUUID}=require('node:crypto');
const bounds=[25,50,100,250,500,1000,2500,5000,10000,30000];
function fresh(){
  return {completed:0,aborted:0,slow:0,limited:0,maxMs:0,status:{'2xx':0,'3xx':0,'4xx':0,'5xx':0,other:0},hist:Array(bounds.length+1).fill(0)};
}
// Only aggregate timings/status. Never log URLs, query strings, user IDs,
// headers, bodies, GPS, or database exceptions. Storage is constant-size.
function createRequestMonitor({now=()=>performance.now(),log=summary=>console.info('MANDOB_HTTP_METRICS '+JSON.stringify(summary)),requestId=randomUUID,slowMs=1000}={}){
  let stats=fresh();
  function middleware(_req,res,next){
    const started=now();
    res.setHeader('X-Request-Id',requestId());
    let settled=false;
    function done(aborted){
      if(settled)return;
      settled=true;
      const elapsed=Math.max(0,now()-started);
      if(aborted){stats.aborted++;return;}
      stats.completed++;
      if(elapsed>=slowMs)stats.slow++;
      if(res.statusCode===429)stats.limited++;
      stats.maxMs=Math.max(stats.maxMs,elapsed);
      const group=Math.floor(res.statusCode/100)+'xx';
      stats.status[Object.hasOwn(stats.status,group)?group:'other']++;
      const bucket=bounds.findIndex(bound=>elapsed<=bound);
      stats.hist[bucket<0?bounds.length:bucket]++;
    }
    res.once('finish',()=>done(false));
    res.once('close',()=>done(!res.writableFinished));
    next();
  }
  function flush(){
    if(!stats.completed&&!stats.aborted)return null;
    const current=stats;
    stats=fresh();
    let running=0,p95UpperMs=null;
    if(current.completed){
      const rank=Math.ceil(current.completed*.95);
      for(let i=0;i<current.hist.length;i++){
        running+=current.hist[i];
        if(running>=rank){p95UpperMs=i<bounds.length?bounds[i]:Math.ceil(current.maxMs);break;}
      }
    }
    const {hist,...summary}=current;
    const result={...summary,maxMs:Math.ceil(current.maxMs),p95UpperMs};
    log(result);
    return result;
  }
  return {middleware,flush};
}
module.exports={createRequestMonitor};
