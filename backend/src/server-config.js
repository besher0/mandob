'use strict';
const {isIP}=require('node:net');

function integer(env,name,fallback,min,max){
  const raw=env[name];
  if(raw===undefined)return fallback;
  if(!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<min||Number(raw)>max)
    throw new Error('Invalid '+name);
  return Number(raw);
}
function readServerConfig(env=process.env){
  const production=env.NODE_ENV==='production';
  if(env.NODE_ENV!==undefined&&!['development','test','production'].includes(env.NODE_ENV))
    throw new Error('Invalid NODE_ENV');
  if(env.TRUST_PROXY!==undefined&&!['0','1'].includes(env.TRUST_PROXY))
    throw new Error('Invalid TRUST_PROXY');
  if(production||env.WEB_ORIGIN!==undefined){
    let origin;
    try{origin=new URL(env.WEB_ORIGIN);}catch{throw new Error('Invalid WEB_ORIGIN');}
    if(!['http:','https:'].includes(origin.protocol)||
       (production&&origin.protocol!=='https:')||origin.origin!==env.WEB_ORIGIN||
       origin.username||origin.password)
      throw new Error('Invalid WEB_ORIGIN');
  }
  if(production){
    let db;
    try{db=new URL(env.DATABASE_URL);}catch{throw new Error('Invalid DATABASE_URL');}
    if(!['postgresql:','postgres:'].includes(db.protocol)||!db.hostname||
       !db.username||db.pathname.length<2||db.hash)
      throw new Error('Invalid DATABASE_URL');
  }
  const host=env.HOST;
  if(host!==undefined&&host!=='localhost'&&!isIP(host))
    throw new Error('Invalid HOST');
  const port=integer(env,'PORT',3000,1,65535);
  const headersTimeout=integer(env,'HTTP_HEADERS_TIMEOUT_MS',15000,1000,120000);
  const requestTimeout=integer(env,'HTTP_REQUEST_TIMEOUT_MS',120000,1000,600000);
  const keepAliveTimeout=integer(env,'HTTP_KEEP_ALIVE_TIMEOUT_MS',5000,1000,60000);
  if(headersTimeout>requestTimeout)throw new Error('HTTP_HEADERS_TIMEOUT_MS must not exceed HTTP_REQUEST_TIMEOUT_MS');
  return {port,host,headersTimeout,requestTimeout,keepAliveTimeout};
}
function applyHttpLimits(server,config){
  server.headersTimeout=config.headersTimeout;
  server.requestTimeout=config.requestTimeout;
  server.keepAliveTimeout=config.keepAliveTimeout;
  server.maxHeadersCount=100;
  return server;
}
module.exports={readServerConfig,applyHttpLimits};
