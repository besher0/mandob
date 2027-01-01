'use strict';
const {prisma,HttpError,companyId,visitScope}=require('./auth');
const {visitHistorySelect,listVisit}=require('./visit-service');
const {doctorTargetWhere}=require('./doctor-access');
const {parseTargetSamples}=require('./target-samples');
const {move}=require('./sample-stock-service');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const types={DOCTOR:['doctor','doctorId'],PHARMACY:['pharmacy','pharmacyId'],HOSPITAL:['hospital','hospitalId']};
const EDIT_MS=5*60*60*1000;
function canEditVisit(user,visit,now=Date.now()){
  return user.role!=='REP'||(now>=visit.createdAt.getTime()&&now-visit.createdAt.getTime()<EDIT_MS);
}
async function scopedVisit(tx,user,id){
  const visit=await tx.visit.findFirst({where:{...visitScope(user),id},
    select:{...visitHistorySelect,companyId:true}});
  if(!visit)throw new HttpError(404,'الجولة غير موجودة');
  if(!canEditVisit(user,visit))throw new HttpError(403,'انتهت مهلة تعديل الجولة البالغة 5 ساعات');
  return visit;
}
async function options(tx,user,visit){
  const c=visit.companyId,rep=await tx.user.findFirst({where:{id:visit.repId,companyId:c},
    select:{id:true,companyId:true,role:true,active:true,teamId:true,specialtyMode:true,repSpecialties:{select:{specialty:true}},
      repProducts:{select:{productId:true}},team:{select:{products:{select:{productId:true}},
        specialties:{select:{specialty:true}}}}}});
  if(!rep)throw new HttpError(404,'المندوب غير موجود');
  const assignments=await tx.repArea.findMany({where:{repId:rep.id,area:{companyId:c}},select:{areaId:true}});
  const areaIds=assignments.map(a=>a.areaId);
  const oldIds=new Set(visit.targets.map(t=>t.doctorId||t.pharmacyId||t.hospitalId));
  const [model]=types[visit.type];
  const where=user.role==='REP'?(visit.type==='DOCTOR'?doctorTargetWhere(rep,c):
    {companyId:c,active:true,areaId:{in:areaIds}}):{companyId:c,active:true};
  const rows=await tx[model].findMany({where:{OR:[...(where?[where]:[]),{companyId:c,id:{in:[...oldIds].filter(Boolean)}}]},
    select:{id:true,name:true,areaId:true,...(visit.type==='DOCTOR'?{doctorAreas:{select:{areaId:true}}}:{})}});
  const areas=await tx.area.findMany({where:{companyId:c},select:{id:true,name:true}});
  const areaNames=new Map(areas.map(a=>[a.id,a.name]));
  const targets=rows.map(r=>({id:r.id,name:r.name,areas:[...new Set([r.areaId,...(r.doctorAreas||[]).map(a=>a.areaId)])]
    .filter(id=>id&&areaNames.has(id)&&(user.role!=='REP'||areaIds.includes(id)))
    .map(id=>({id,name:areaNames.get(id)}))}));
  const assigned=new Set((rep.teamId?rep.team?.products||[]:rep.repProducts).map(p=>p.productId));
  const oldProducts=new Set(visit.products.map(p=>p.productId));
  const products=await tx.product.findMany({where:{companyId:c,OR:[
    {active:true,...(user.role==='REP'?{id:{in:[...assigned]}}:{})},{id:{in:[...oldProducts]}}]},
    select:{id:true,name:true}});
  const stocks=await tx.sampleStock.findMany({where:{companyId:c,holderType:'REP',holderId:rep.id},
    select:{productId:true,quantity:true}});
  const stock=new Map(stocks.map(s=>[s.productId,s.quantity]));
  // Previously recorded quantities are available for reallocation during editing.
  const prior=new Map(visit.products.map(p=>[p.productId,p.quantity]));
  return {targets,products:products.map(p=>({...p,stockQuantity:(stock.get(p.id)||0)+(prior.get(p.id)||0)}))};
}
async function visitEditOptions(user,id){
  return prisma.$transaction(async tx=>{
    const visit=await scopedVisit(tx,user,id);
    return options(tx,user,visit);
  });
}
async function editVisitContent(user,id,input){
  const ids=input?.targetIds;
  if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(x=>typeof x!=='string'||!UUID.test(x))||new Set(ids).size!==ids.length)
    throw new HttpError(400,'الجهات غير صالحة');
  const areas=input.areaByTarget;
  if(!areas||typeof areas!=='object'||Array.isArray(areas)||Object.keys(areas).length!==ids.length||
    ids.some(x=>typeof areas[x]!=='string'||!UUID.test(areas[x])))
    throw new HttpError(400,'حدد منطقة كل جهة');
  const allocation=parseTargetSamples(ids,input.targetSamples);
  if(!allocation)throw new HttpError(400,'بيانات العينات غير صالحة');
  try{
    return await prisma.$transaction(async tx=>{
      const visit=await scopedVisit(tx,user,id);
      const opts=await options(tx,user,visit);
      for(const targetId of ids){
        const target=opts.targets.find(t=>t.id===targetId);
        if(!target||!target.areas.some(a=>a.id===areas[targetId]))
          throw new HttpError(403,'جهة أو منطقة غير مسموحة');
      }
      const before=new Map(visit.products.map(p=>[p.productId,p.quantity]));
      const after=new Map(allocation.products.map(p=>[p.productId,p.quantity]));
      if([...after.keys()].some(p=>!opts.products.some(x=>x.id===p)))
        throw new HttpError(403,'صنف غير مسموح');
      for(const productId of new Set([...before.keys(),...after.keys()])){
        const delta=(after.get(productId)||0)-(before.get(productId)||0);
        if(!delta)continue;
        // Only recorded consumption can be returned for historical tours.
        if(delta<0){
          const movements=await tx.sampleMovement.findMany({where:{companyId:visit.companyId,visitId:id,productId}});
          const net=movements.reduce((n,m)=>n+(m.movementType==='VISIT_CONSUMPTION'?m.quantity:m.movementType==='VISIT_REVERSAL'?-m.quantity:0),0);
          if(-delta>net)throw new HttpError(409,'لا يمكن إرجاع عينات قديمة دون حركة صرف مسجلة');
        }
        await move(tx,{companyId:visit.companyId,productId,quantity:Math.abs(delta),
          from:delta>0?{type:'REP',id:visit.repId}:null,
          to:delta<0?{type:'REP',id:visit.repId}:null,actorId:user.id,
          movementType:delta>0?'VISIT_CONSUMPTION':'VISIT_REVERSAL',visitId:id});
      }
      const [,field]=types[visit.type];
      await tx.visitTarget.deleteMany({where:{visitId:id}});
      await tx.visitTarget.createMany({data:ids.map(targetId=>({visitId:id,[field]:targetId,
        areaIdAtVisit:areas[targetId],sampleQuantities:allocation.byTarget.get(targetId)}))});
      await tx.visitProduct.deleteMany({where:{visitId:id}});
      if(allocation.products.length)await tx.visitProduct.createMany({data:allocation.products.map(p=>({visitId:id,...p}))});
      await tx.auditLog.create({data:{companyId:visit.companyId,actorId:user.id,action:'UPDATE',entity:'VISIT',entityId:id}});
      return listVisit(await tx.visit.findUnique({where:{id},select:visitHistorySelect}));
    },{isolationLevel:'Serializable',maxWait:10000,timeout:20000});
  }catch(err){
    if(err.code==='P2034')throw new HttpError(409,'تغيرت الجولة أو الأرصدة، أعد المحاولة');
    throw err;
  }
}
module.exports={canEditVisit,visitEditOptions,editVisitContent};
