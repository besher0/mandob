'use strict';
const {app}=require('./app');
const {prisma}=require('./auth');
const {createGracefulShutdown}=require('./graceful-shutdown');
const port=Number(process.env.PORT)||3000;
const server=app.listen(port,()=>console.log('Mandob PostgreSQL API on port '+port));
const shutdown=createGracefulShutdown(server,()=>prisma.$disconnect());
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,shutdown);
