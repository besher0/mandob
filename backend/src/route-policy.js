'use strict';
const {prisma,HttpError,requireRole,companyId,requireString,safeInt}=require('./auth');
const {UUID,requireCompany}=require('./route-helpers');

const ADMIN=['COMPANY_ADMIN'];
const MANAGEMENT=['COMPANY_ADMIN','TEAM_MANAGER'];
const GRADE=['A','B','C'];
// Optional paging preserves existing all-record responses for older v2 callers,
// but allows newer clients to request bounded windows on management directories.
function optionalPage(query,max=500){
  if(query?.limit===undefined && query?.offset===undefined)return {};
  return {take:safeInt(query.limit??100,'limit',1,max),
    skip:safeInt(query.offset??0,'offset',0,100000)};
}
function grade(value) { if(!GRADE.includes(value))throw new HttpError(400,'تصنيف غير صالح');return value; }
function safeList(value,max=100) {
  if(!Array.isArray(value)||value.length>max||value.some(v=>typeof v!=='string'||!UUID.test(v)))
    throw new HttpError(400,'قائمة معرّفات غير صحيحة');
  return [...new Set(value)];
}
function onlyCompany(req,allowed=MANAGEMENT){requireRole(req.user,allowed);return requireCompany(req);}
// Persist a database mutation and its audit event in a single transaction.
async function auditWrite(user,action,entity,entityId,work,options){
  return prisma.$transaction(async(tx)=>{
    const value=await work(tx);
    const resolvedId=typeof entityId==='function'?entityId(value):entityId;
    await tx.auditLog.create({data:{companyId:user.companyId||null,
      actorId:user.id,action,entity,entityId:resolvedId}});
    return value;
  },options);
}
function normalizedStringList(items,max=40) {
  if(!Array.isArray(items)||items.length>max)throw new HttpError(400,'قائمة غير صحيحة');
  return [...new Set(items.map(x=>requireString(x,'name',120)))];
}
function parseRepOptions(payload,role,teamId){
  const keys=['specialtyMode','customSpecialties','customProductIds'];
  if(role!=='REP'){
    if(keys.some(k=>payload[k]!==undefined))
      throw new HttpError(400,'التخصيصات الفردية للمندوب فقط');
    return {mode:'TEAM',specialties:null,products:null};
  }
  const mode=payload.specialtyMode;
  if(mode!==undefined&&!['TEAM','CUSTOM'].includes(mode))
    throw new HttpError(400,'وضع الاختصاصات غير صحيح');
  const specialties=payload.customSpecialties===undefined?null:
    normalizedStringList(payload.customSpecialties);
  const products=payload.customProductIds===undefined?null:
    safeList(payload.customProductIds);
  if(mode==='TEAM'&&specialties?.length)
    throw new HttpError(400,'عند اتباع الفريق لا ترسل اختصاصات مخصصة');
  if(teamId&&products?.length)
    throw new HttpError(400,'منتجات المندوب المخصصة مسموحة فقط بدون فريق');
  return {mode,specialties,products};
}

const teamRelations={
  province:{select:{id:true,name:true}},
  _count:{select:{users:true}},
  specialties:{orderBy:{specialty:'asc'}},
  products:{include:{product:{select:{id:true,name:true,priority:true,targetSpecialties:true}}}}
};

module.exports={ADMIN,MANAGEMENT,GRADE,optionalPage,grade,safeList,onlyCompany,auditWrite,normalizedStringList,parseRepOptions,teamRelations};
