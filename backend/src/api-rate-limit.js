'use strict';
const {performance}=require('node:perf_hooks');

function positiveInt(value,name,fallback){
  if(value===undefined)return fallback;
  if(!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value))||Number(value)<1)
    throw new Error(name+' must be a positive safe integer');
  return Number(value);
}

// Fixed-window per authenticated user. Monotonic time avoids wall-clock jumps.
// Insertion order tracks expiry; expired entries are removed before admitting new keys.
function createWindowLimiter({limit,windowMs=60000,maxEntries=10000,now=()=>performance.now()}){
  for(const n of [limit,windowMs,maxEntries])
    if(!Number.isSafeInteger(n)||n<1)throw new RangeError('Invalid rate limit configuration');
  const entries=new Map();
  return function consume(key){
    const time=now();
    for(const [oldKey,entry] of entries){
      if(entry.until>time)break;
      entries.delete(oldKey);
    }
    let entry=entries.get(key);
    if(!entry){
      if(entries.size>=maxEntries){
        const oldest=entries.values().next().value;
        return {allowed:false,retryAfter:Math.max(1,Math.ceil((oldest.until-time)/1000))};
      }
      entry={count:0,until:time+windowMs};
      entries.set(key,entry);
    }
    if(entry.count>=limit)
      return {allowed:false,retryAfter:Math.max(1,Math.ceil((entry.until-time)/1000))};
    entry.count++;
    return {allowed:true};
  };
}

function createAuthenticatedRateLimit({env=process.env,now}={}){
  const read=createWindowLimiter({limit:positiveInt(env.API_READ_RATE_LIMIT,'API_READ_RATE_LIMIT',600),now});
  const write=createWindowLimiter({limit:positiveInt(env.API_WRITE_RATE_LIMIT,'API_WRITE_RATE_LIMIT',120),now});
  return (req,res,next)=>{
    // Logout must remain available, even when a user exhausts their quota.
    if(!req.user?.id||req.method==='OPTIONS'||(req.method==='POST'&&req.path==='/logout'))
      return next();
    const limiter=req.method==='GET'||req.method==='HEAD'?read:write;
    const result=limiter(req.user.id);
    if(result.allowed)return next();
    res.setHeader('Retry-After',String(result.retryAfter));
    return res.status(429).json({error:'طلبات كثيرة، حاول بعد قليل',code:'RATE_LIMITED'});
  };
}
// Source-level admission control runs before JSON parsing and session DB lookup.
// Generous shared-IP defaults protect offices/NAT; stricter login limits include
// successful and malformed attempts, in addition to the existing failure limiter.
function createSourceRateLimit({env=process.env,now}={}){
  const all=createWindowLimiter({limit:positiveInt(env.API_SOURCE_RATE_LIMIT,'API_SOURCE_RATE_LIMIT',12000),now});
  const login=createWindowLimiter({limit:positiveInt(env.API_LOGIN_SOURCE_RATE_LIMIT,'API_LOGIN_SOURCE_RATE_LIMIT',180),now});
  return (req,res,next)=>{
    if(req.method==='OPTIONS')return next();
    const key=req.ip||req.socket?.remoteAddress||'unknown';
    const result=all(key);
    const isLogin=req.method==='POST'&&/^\/login\/?$/i.test(req.path);
    const decision=result.allowed&&isLogin?login(key):result;
    if(decision.allowed)return next();
    res.setHeader('Retry-After',String(decision.retryAfter));
    return res.status(429).json({error:'طلبات كثيرة، حاول بعد قليل',code:'RATE_LIMITED'});
  };
}
module.exports={createWindowLimiter,createAuthenticatedRateLimit,createSourceRateLimit};
