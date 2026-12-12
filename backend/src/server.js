'use strict';
require('dotenv').config();
const {readServerConfig,applyHttpLimits}=require('./server-config');
// Validate before importing the application or initializing Prisma.
const config=readServerConfig();
const {app,requestMonitor}=require('./app');
const {prisma}=require('./auth');
const {createGracefulShutdown}=require('./graceful-shutdown');
const {startSessionMaintenance}=require('./session-maintenance');
const server=applyHttpLimits(require('node:http').createServer(app),config);
server.listen(config.port,config.host,()=>console.log('Mandob PostgreSQL API on port '+config.port));
const sessionMaintenance=startSessionMaintenance(prisma);
const metricsTimer=setInterval(()=>requestMonitor.flush(),60000);
metricsTimer.unref();
const shutdown=createGracefulShutdown(server,async()=>{
  clearInterval(metricsTimer);
  requestMonitor.flush();
  await sessionMaintenance.stop();
  await prisma.$disconnect();
});
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,shutdown);
