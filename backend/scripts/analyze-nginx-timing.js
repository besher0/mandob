'use strict';
// Local read-only Nginx timing analysis. Never emit raw paths, query strings,
// user identifiers, IP addresses, log lines or exception messages.
const fs=require('node:fs');
const TOP=new Set(('me login logout dashboard settings teams users companies provinces areas area-groups doctors pharmacies hospitals products visits leaves weekly-visits-count rep-report rep-reports rep-plan rep-workspace-summary analytics reports manager sales samples sample-stock doctor-goals cycles specialties visit-location-policy').split(' '));
const SUB=new Set(('frequency frequency.xlsx area-coverage summary rep-overview product-performance cycles visits visits.xlsx reports orders options details status export import preview apply history assignments specialties team-weekly-activity team-overview team-coverage team-reps areas coverage products stock distribution transfer rep-report submissions download attachment review approve reject archive restore').split(' '));
function canonicalPath(path){
  if(typeof path!=='string'||path.length>512||!path.startsWith('/api/'))return 'other';
  const parts=path.split('?')[0].split('/').filter(Boolean);
  if(parts.length<2||!TOP.has(parts[1]))return '/api/:other';
  const result=['api',parts[1]];
  for(const part of parts.slice(2,5)){
    if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(part)||/^\d+$/.test(part))
      result.push(':id');
    else if(SUB.has(part))result.push(part);
    else {result.push(':other');break;}
  }
  if(parts.length>5)result.push(':other');
  return '/'+result.join('/');
}
function parseLine(line){
  const m=/^(\S+) path=(\S+) status=(\d{3}) total=(\d+(?:\.\d+)?) upstream=(.*?) upstream_header=(.*?)\s*$/.exec(line);
  if(!m)return null;
  const time=Date.parse(m[1]),status=Number(m[3]),total=Number(m[4])*1000;
  if(!Number.isFinite(time)||status<100||status>599||!Number.isFinite(total))return null;
  // A retry can contain several upstream timings. Never misrepresent it as
  // a single database/API measurement; exclude it from upstream percentiles.
  const upstream=/^\d+(?:\.\d+)?$/.test(m[5])?Number(m[5])*1000:null;
  return {time,path:canonicalPath(m[2]),status,total,upstream:Number.isFinite(upstream)?upstream:null};
}
function percentile(values,p){
  if(!values.length)return null;
  const sorted=values.slice().sort((a,b)=>a-b);
  return Number(sorted[Math.ceil(sorted.length*p)-1].toFixed(1));
}
function analyze(lines,{since=-Infinity,minRequests=1,maxGroups=256}={}){
  const groups=new Map();
  let malformed=0,excluded=0,requests=0;
  for(const line of lines){
    if(!line.trim())continue;
    const r=parseLine(line);
    if(!r){malformed++;continue;}
    if(r.time<since){excluded++;continue;}
    requests++;
    let key=r.path;
    if(!groups.has(key)&&groups.size>=maxGroups)key='/api/:overflow';
    if(!groups.has(key))groups.set(key,{requests:0,success:0,clientErrors:0,serverErrors:0,successfulTotal:[],successfulUpstream:[]});
    const g=groups.get(key);
    g.requests++;
    if(r.status>=500)g.serverErrors++;
    else if(r.status>=400)g.clientErrors++;
    else if(r.status>=200&&r.status<300){
      g.success++;
      g.successfulTotal.push(r.total);
      if(r.upstream!==null)g.successfulUpstream.push(r.upstream);
    }
  }
  const routes=[...groups].filter(([,g])=>g.requests>=minRequests).map(([route,g])=>({
    route,requests:g.requests,success:g.success,clientErrors:g.clientErrors,serverErrors:g.serverErrors,
    totalP50Ms:percentile(g.successfulTotal,.5),totalP95Ms:percentile(g.successfulTotal,.95),
    totalMaxMs:percentile(g.successfulTotal,1),upstreamSamples:g.successfulUpstream.length,
    upstreamP95Ms:percentile(g.successfulUpstream,.95)
  })).sort((a,b)=>(b.totalP95Ms??-1)-(a.totalP95Ms??-1)||b.requests-a.requests||a.route.localeCompare(b.route));
  return {requests,malformed,excluded,routes};
}
function readTail(file,{maxBytes=8*1024*1024,maxLines=50000}={}){
  const fd=fs.openSync(file,'r');
  try{
    const stat=fs.fstatSync(fd);
    if(!stat.isFile())throw Error('Expected regular log file');
    const start=Math.max(0,stat.size-maxBytes);
    const bytes=Buffer.alloc(stat.size-start);
    const count=fs.readSync(fd,bytes,0,bytes.length,start);
    let lines=bytes.subarray(0,count).toString('utf8').split('\n');
    if(start>0)lines.shift();
    // A concurrent write can leave a partial final line.
    if(lines.at(-1)!=='')lines.pop();
    const truncated=start>0||lines.length>maxLines+1;
    return {lines:lines.slice(-(maxLines+1)),truncated};
  }finally{fs.closeSync(fd);}
}
if(require.main===module){
  try{
    const file=process.argv[2]||'/var/log/nginx/mandob-timing.log';
    const rawSince=process.argv[3];
    const since=rawSince?Date.parse(rawSince):-Infinity;
    if(rawSince&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(rawSince)||!Number.isFinite(since)))
      throw Error('Invalid ISO timestamp');
    const {lines,truncated}=readTail(file);
    console.log(JSON.stringify({truncated,...analyze(lines,{since})},null,2));
  }catch{console.error('Unable to analyze timing log. Check file access and ISO timestamp.');process.exitCode=1;}
}
module.exports={canonicalPath,parseLine,percentile,analyze,readTail};
