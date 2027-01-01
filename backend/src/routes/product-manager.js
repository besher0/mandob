'use strict';
const {prisma,HttpError,requireString}=require('../auth');
const {onlyCompany,auditWrite}=require('../route-policy');
const {validId}=require('../route-helpers');
const {checkedInput}=require('../request-validation');
function registerProductManagerRoutes(route){
 const manager=req=>onlyCompany(req,['PRODUCT_MANAGER']);
 const own=req=>({companyId:manager(req),authorId:req.user.id,targetType:{in:['ALL','TEAM','REP']}});
 async function payload(tx,c,input){
  checkedInput(input,['targetType','targetId','body']);
  const {targetType}=input;
  if(!['ALL','TEAM','REP'].includes(targetType))throw new HttpError(400,'استهداف غير صالح');
  const targetId=targetType==='ALL'?null:validId(input.targetId);
  if(targetType==='TEAM'&&!await tx.team.findFirst({where:{id:targetId,companyId:c}}))throw new HttpError(400,'فريق غير صالح');
  if(targetType==='REP'&&!await tx.user.findFirst({where:{id:targetId,companyId:c,role:'REP'}}))throw new HttpError(400,'مندوب غير صالح');
  return {targetType,targetId,body:requireString(input.body,'الملاحظة',2000)};
 }
 route('get','/api/product-manager/targets',async(req,res)=>{
  const companyId=manager(req);
  const [teams,reps]=await Promise.all([prisma.team.findMany({where:{companyId},select:{id:true,name:true},orderBy:{name:'asc'}}),prisma.user.findMany({where:{companyId,role:'REP',active:true},select:{id:true,name:true},orderBy:{name:'asc'}})]);
  res.json({teams,reps});
 });
 route('get','/api/product-manager/notes',async(req,res)=>res.json(await prisma.productManagerNote.findMany({where:own(req),orderBy:{createdAt:'desc'}})));
 route('post','/api/product-manager/notes',async(req,res)=>{
  const companyId=manager(req);
  const row=await auditWrite(req.user,'CREATE','PRODUCT_MANAGER_NOTE',v=>v.id,async tx=>tx.productManagerNote.create({data:{companyId,authorId:req.user.id,...await payload(tx,companyId,req.body)}}),{isolationLevel:'Serializable'});
  res.status(201).json(row);
 });
 route('patch','/api/product-manager/notes/:id',async(req,res)=>{
  const where={...own(req),id:validId(req.params.id)};
  await auditWrite(req.user,'UPDATE','PRODUCT_MANAGER_NOTE',where.id,async tx=>{
   const data=await payload(tx,where.companyId,req.body);
   if(!(await tx.productManagerNote.updateMany({where,data})).count)throw new HttpError(404,'الملاحظة غير موجودة');
  },{isolationLevel:'Serializable'});res.json({success:true});
 });
 route('delete','/api/product-manager/notes/:id',async(req,res)=>{
  const where={...own(req),id:validId(req.params.id)};
  await auditWrite(req.user,'DELETE','PRODUCT_MANAGER_NOTE',where.id,async tx=>{
   if(!(await tx.productManagerNote.deleteMany({where})).count)throw new HttpError(404,'الملاحظة غير موجودة');
  });res.json({success:true});
 });
 route('get','/api/rep/product-manager-notes',async(req,res)=>{
  const companyId=onlyCompany(req,['REP']);
  res.json(await prisma.productManagerNote.findMany({where:{companyId,OR:[{targetType:'ALL'},{targetType:'REP',targetId:req.user.id},...(req.user.teamId?[{targetType:'TEAM',targetId:req.user.teamId}]:[])]},select:{id:true,body:true,createdAt:true},orderBy:{createdAt:'desc'}}));
 });
 route('put','/api/product-manager/inbox/:id/reply',async(req,res)=>{
  const companyId=manager(req),noteId=validId(req.params.id);
  checkedInput(req.body,['body']);
  const body=requireString(req.body.body,'الرد',2000);
  const reply=await auditWrite(req.user,'UPDATE','PRODUCT_MANAGER_NOTE_REPLY',noteId,async tx=>{
   const note=await tx.productManagerNote.findFirst({where:{id:noteId,companyId,targetType:'INBOX'},select:{id:true}});
   if(!note)throw new HttpError(404,'الملاحظة غير موجودة');
   return tx.productManagerNoteReply.upsert({where:{noteId},
    create:{noteId,managerId:req.user.id,body},update:{managerId:req.user.id,body}});
  },{isolationLevel:'Serializable'});
  res.json(reply);
 });
 route('get','/api/rep/product-manager-replies',async(req,res)=>{
  const companyId=onlyCompany(req,['REP']);
  const notes=await prisma.productManagerNote.findMany({
   where:{companyId,authorId:req.user.id,targetType:'INBOX',reply:{isNot:null}},
   select:{id:true,body:true,createdAt:true,reply:{select:{body:true,createdAt:true,updatedAt:true}}},
   orderBy:{createdAt:'desc'}});
  res.json(notes);
 });
 route('get','/api/product-manager/inbox',async(req,res)=>{
  const companyId=manager(req);
  const notes=await prisma.productManagerNote.findMany({where:{companyId,targetType:'INBOX'},include:{reply:true},orderBy:{createdAt:'desc'}});
  const authors=await prisma.user.findMany({where:{companyId,id:{in:notes.map(n=>n.authorId)}},select:{id:true,name:true}});
  res.json(notes.map(n=>({...n,authorName:authors.find(a=>a.id===n.authorId)?.name||'مندوب'})));
 });
}
module.exports={registerProductManagerRoutes};
