'use strict';
const {app,requestMonitor}=require('./app');
const {prisma}=require('./auth');
const {createGracefulShutdown}=require('./graceful-shutdown');
const {startSessionMaintenance}=require('./session-maintenance');
const port=Number(process.env.PORT)||3000;
const server=app.listen(port,()=>console.log('Mandob PostgreSQL API on port '+port));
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
