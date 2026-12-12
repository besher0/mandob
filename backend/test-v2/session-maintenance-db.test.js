'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
test('real PostgreSQL cleanup removes only expired sessions and preserves active sessions', {
  skip:process.env.RUN_DB_TESTS!=='1',timeout:30000
},async()=>{
  const db=new URL(process.env.DATABASE_URL||'');
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(db.hostname));
  assert.equal(db.pathname,'/mandob_test');
  assert.notEqual(process.env.NODE_ENV,'production');
  const {prisma}=require('../src/auth');
  const {pruneExpiredSessions}=require('../src/session-maintenance');
  let user;
  try{
    user=await prisma.user.create({data:{name:'Synthetic cleanup',username:'cleanup-'+randomUUID(),
      role:'REP',passwordHash:'NON_LOGIN_FIXTURE'}});
    const now=new Date(),expired=randomBytes(32).toString('hex'),valid=randomBytes(32).toString('hex');
    await prisma.authSession.createMany({data:[
      {tokenHash:expired,userId:user.id,expiresAt:new Date(now.getTime()-1000)},
      {tokenHash:valid,userId:user.id,expiresAt:new Date(now.getTime()+60000)}
    ]});
    await pruneExpiredSessions(prisma,{now});
    const remaining=await prisma.authSession.findMany({where:{userId:user.id},select:{tokenHash:true}});
    assert.deepEqual(remaining,[{tokenHash:valid}]);
  }finally{
    if(user)await prisma.user.delete({where:{id:user.id}});
    await prisma.$disconnect();
  }
});
