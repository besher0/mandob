'use strict';
const {prisma,HttpError,companyId,visitScope,asDate,validateLocation}=require('./auth');
const {sameVisit}=require('./domain');
const {parseTargetSamples}=require('./target-samples');
const {doctorTargetWhere}=require('./doctor-access');
const {move:moveSampleStock}=require('./sample-stock-service');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPES={DOCTOR:{model:'doctor',field:'doctorId'},PHARMACY:{model:'pharmacy',field:'pharmacyId'},
  HOSPITAL:{model:'hospital',field:'hospitalId'}};
const include={
  rep:{select:{id:true,name:true,teamId:true}},
  targets:{include:{
    doctor:{select:{id:true,name:true}},pharmacy:{select:{id:true,name:true}},
    hospital:{select:{id:true,name:true}},areaAtVisit:{select:{id:true,name:true}}
  }},
  products:{select:{productId:true,quantity:true,product:{select:{id:true,name:true}}}}
};
// Read-only history needs exactly the fields emitted by listVisit.
// Submission/replay keeps the original include, including ownership fields.
const visitHistorySelect={
  id:true,repId:true,teamIdAtVisit:true,type:true,visitDate:true,note:true,createdAt:true,
  latitude:true,longitude:true,locationAccuracy:true,locationCapturedAt:true,
  rep:{select:{name:true}},
  targets:{select:{
    doctorId:true,pharmacyId:true,hospitalId:true,areaIdAtVisit:true,sampleQuantities:true,
    doctor:{select:{name:true}},pharmacy:{select:{name:true}},
    hospital:{select:{name:true}},areaAtVisit:{select:{name:true}}
  }},
  products:{select:{productId:true,quantity:true,product:{select:{name:true}}}}
};
function dateString(date){return date.toISOString().slice(0,10);}
function listVisit(v){
  const productNames=new Map((v.products||[]).map(link=>[link.productId,link.product?.name||null]));
  return {
  id:v.id,repId:v.repId,repName:v.rep?.name,teamIdAtVisit:v.teamIdAtVisit,
  type:v.type,visitDate:dateString(v.visitDate),note:v.note||null,createdAt:v.createdAt,
  location:{latitude:v.latitude,longitude:v.longitude,accuracy:v.locationAccuracy,
    capturedAt:v.locationCapturedAt},
  targets:v.targets.map(t=>({
    id:t.doctorId||t.pharmacyId||t.hospitalId,
    name:t.doctor?.name||t.pharmacy?.name||t.hospital?.name,
    areaIdAtVisit:t.areaIdAtVisit,areaNameAtVisit:t.areaAtVisit?.name||null,
    samples:Array.isArray(t.sampleQuantities)?t.sampleQuantities.map(item=>({
      id:item.productId,quantity:item.quantity,
      name:productNames.get(item.productId)||null
    })):null
  })),
  products:(v.products||[]).map(link=>({
    id:link.productId,name:link.product?.name||null,quantity:link.quantity
  }))
};}
async function submitVisit(user,input){
  if(user.role!=='REP')throw new HttpError(403,'لا يمكن تسجيل الجولة إلا من حساب مندوب');
  const company=companyId(user);
  const type=input?.type;
  if(!Object.hasOwn(TYPES,type))throw new HttpError(400,'نوع الجولة غير صحيح');
  const pm=input?.productManagerNote;
  if(pm!==undefined&&(typeof pm!=='string'||pm.length>2000))throw new HttpError(400,'ملاحظة مدير المنتج غير صالحة');
  const rawNote=input?.note;
  if(rawNote!==undefined&&rawNote!==null&&
    (typeof rawNote!=='string'||rawNote.length>2000))
    throw new HttpError(400,'ملاحظة الجولة يجب أن تكون نصاً لا يتجاوز 2000 محرف');
  const note=typeof rawNote==='string'?rawNote.trim()||null:null;
  const raw=input?.targetIds;
  if(!Array.isArray(raw)||raw.length===0||raw.length>100||
    raw.some(id=>typeof id!=='string'||!UUID.test(id))||new Set(raw).size!==raw.length)
    throw new HttpError(400,'قائمة الجهات تحتوي عناصر غير صحيحة أو مكررة');
  const visitDate=asDate(input?.visitDate);
  if(visitDate.getTime()>Date.now())throw new HttpError(400,'لا يمكن تسجيل جولة بتاريخ مستقبلي');
  if(typeof input?.clientVisitId!=='string'||!UUID.test(input.clientVisitId))
    throw new HttpError(400,'معرّف الجولة غير صحيح');

  const areaByTarget=input?.areaByTarget;
  if(areaByTarget!==undefined){
    if(!areaByTarget||typeof areaByTarget!=='object'||Array.isArray(areaByTarget)||
      Object.keys(areaByTarget).length!==raw.length||
      Object.keys(areaByTarget).some(id=>!raw.includes(id)||typeof areaByTarget[id]!=='string'||
        !UUID.test(areaByTarget[id])))
      throw new HttpError(400,'لازم تحدد منطقة صحيحة لكل جهة ضمن الجولة');
  }

  const hasTargetSamples=input?.targetSamples!==undefined;
  const allocation=hasTargetSamples?parseTargetSamples(raw,input.targetSamples):null;
  if(hasTargetSamples&&(!allocation||input.products!==undefined))
    throw new HttpError(400,'سجّل العينات لكل جهة مرة واحدة وبكميات صحيحة');
  const products=allocation?allocation.products:input?.products??[];
  if(!Array.isArray(products)||products.length>100||
    products.some(item=>!item||typeof item!=='object'||Array.isArray(item)||
      typeof item.productId!=='string'||!UUID.test(item.productId)||
      !Number.isInteger(item.quantity)||item.quantity<0||item.quantity>1000000)||
    new Set(products.map(item=>item.productId)).size!==products.length)
    throw new HttpError(400,'بيانات الأصناف أو الكميات غير صحيحة');

  const owner={companyId:company,repId:user.id};
  async function previous(){
    const deleted=await prisma.auditLog.findFirst({where:{companyId:company,entity:'VISIT_CLIENT_ID',entityId:input.clientVisitId,action:'DELETE'},select:{id:true}});
    if(deleted)throw new HttpError(409,'حذف مدير الشركة هذه الجولة سابقاً');
    const old=await prisma.visit.findUnique({where:{clientVisitId:input.clientVisitId},include});
    if(!old)return null;
    if(old.companyId!==owner.companyId||old.repId!==owner.repId||!sameVisit(old,input))
      throw new HttpError(409,'رقم الجولة مستخدم لبيانات مختلفة');
    return {id:old.id,duplicate:true};
  }
  const existing=await previous();
  if(existing)return existing;

  const loc=validateLocation(input?.location);
  const {model,field}=TYPES[type];
  try{
    const result=await prisma.$transaction(async(tx)=>{
      const deleted=await tx.auditLog.findFirst({where:{companyId:company,entity:'VISIT_CLIENT_ID',entityId:input.clientVisitId,action:'DELETE'},select:{id:true}});
      if(deleted)throw new HttpError(409,'حذف مدير الشركة هذه الجولة سابقاً');
      const rep=await tx.user.findFirst({
        where:{id:user.id,companyId:company,role:'REP',active:true},
        select:{id:true,role:true,companyId:true,active:true,teamId:true,specialtyMode:true,
          repSpecialties:{select:{specialty:true}},repProducts:{select:{productId:true}},
          team:{select:{id:true,companyId:true,specialties:{select:{specialty:true}},
            products:{select:{productId:true}}}}}
      });
      if(!rep)throw new HttpError(403,'حساب المندوب غير نشط أو لم يعد تابعاً للشركة');
      if(rep.teamId){
        const team=await tx.team.findFirst({where:{id:rep.teamId,companyId:company},select:{id:true}});
        if(!team)throw new HttpError(403,'فريق المندوب لا يتبع شركته');
      }

      const promotedProductIds=products.map(item=>item.productId);
      if(promotedProductIds.length){
        const assignedProductIds=new Set((rep.teamId?rep.team?.products:rep.repProducts||[])
          .map(link=>link.productId));
        if(promotedProductIds.some(id=>!assignedProductIds.has(id)))
          throw new HttpError(403,'يوجد صنف غير مسند للمندوب');
        const activeProducts=await tx.product.count({
          where:{companyId:company,active:true,id:{in:promotedProductIds}}
        });
        if(activeProducts!==promotedProductIds.length)
          throw new HttpError(403,'يوجد صنف غير فعال أو لا يتبع الشركة');
      }

      const repAreaAccess={companyId:company,
        repAreas:{some:{repId:user.id,rep:{companyId:company,role:'REP',active:true}}}};
      const locationAccess=type==='DOCTOR'?
        {OR:[{area:repAreaAccess},{doctorAreas:{some:{area:repAreaAccess}}}]}:{area:repAreaAccess};
      const doctorScope=type==='DOCTOR'?doctorTargetWhere(rep,company):null;
      if(type==='DOCTOR'&&!doctorScope)
        throw new HttpError(403,'لا توجد اختصاصات أطباء مسموحة للمندوب');
      const candidates=await tx[model].findMany({
        where:type==='DOCTOR'?{...doctorScope,id:{in:raw}}:
          {companyId:company,id:{in:raw},active:true,...locationAccess},
        select:type==='DOCTOR'?{id:true,areaId:true,doctorAreas:{select:{areaId:true}}}:
          {id:true,areaId:true}
      });
      if(candidates.length!==raw.length)throw new HttpError(403,type==='DOCTOR'?
        'الطبيب غير مسموح للمندوب ضمن مناطقه واختصاصاته':
        'جهة ليست ضمن مناطق المندوب أو الشركة');

      const assignments=await tx.repArea.findMany({
        where:{repId:user.id,area:{companyId:company}},select:{areaId:true}
      });
      const permittedAreas=new Set(assignments.map(a=>a.areaId));
      const areaForTarget=new Map();
      for(const target of candidates){
        const linkedAreas=new Set([target.areaId,
          ...(type==='DOCTOR'?target.doctorAreas.map(a=>a.areaId):[])]);
        const possible=[...linkedAreas].filter(id=>permittedAreas.has(id));
        const explicitlyChosen=areaByTarget?.[target.id];
        if(explicitlyChosen&&(!permittedAreas.has(explicitlyChosen)||!linkedAreas.has(explicitlyChosen)))
          throw new HttpError(403,'المنطقة المختارة للجهة ليست ضمن مناطق المندوب');
        if(!explicitlyChosen&&possible.length!==1)
          throw new HttpError(400,'الجهة مرتبطة بأكثر من منطقة؛ حدد منطقة الزيارة');
        areaForTarget.set(target.id,explicitlyChosen||possible[0]);
      }

      const created=await tx.visit.create({
        data:{...owner,teamIdAtVisit:rep.teamId,clientVisitId:input.clientVisitId,type,visitDate,note,
          latitude:loc.latitude,longitude:loc.longitude,locationAccuracy:loc.accuracy,
          locationCapturedAt:loc.capturedAt,
          targets:{create:raw.map(id=>({[field]:id,areaIdAtVisit:areaForTarget.get(id),
            ...(allocation?{sampleQuantities:allocation.byTarget.get(id)}:{})}))},
          ...(products.length?{products:{create:products.map(item=>({
            productId:item.productId,quantity:item.quantity
          }))}}:{})
        },include
      });
      if(pm?.trim())await tx.productManagerNote.create({data:{companyId:company,authorId:user.id,targetType:'INBOX',targetId:created.id,body:pm.trim()}});
      // A promotional mention with quantity zero is allowed; samples handed
      // out during the tour must debit the rep's custody exactly once.
      for(const item of products){
        if(item.quantity===0)continue;
        await moveSampleStock(tx,{companyId:company,productId:item.productId,
          from:{type:'REP',id:user.id},to:null,quantity:item.quantity,
          actorId:user.id,movementType:'VISIT_CONSUMPTION',visitId:created.id});
      }
      await tx.auditLog.create({data:{companyId:company,actorId:user.id,action:'CREATE',
        entity:'VISIT',entityId:created.id}});
      return created;
    },{isolationLevel:'Serializable',maxWait:10000,timeout:20000});
    return listVisit(result);
  }catch(err){
    if(err.code==='P2002'){
      const found=await previous();
      if(found)return found;
    }
    if(err.code==='P2034')throw new HttpError(409,'تغيرت بيانات الفريق أثناء حفظ الجولة، أعد المحاولة');
    throw err;
  }
}
async function adminVisitTransaction(user,id,work,allowTeam=false){
  if(user.role!=='COMPANY_ADMIN'&&!(allowTeam&&user.role==='TEAM_MANAGER'))throw new HttpError(403,'ليس لديك صلاحية');
  const c=companyId(user);
  try{
    return await prisma.$transaction(async tx=>{
      const visit=await tx.visit.findFirst({where:{...visitScope(user),id},select:{id:true,repId:true,clientVisitId:true}});
      if(!visit)throw new HttpError(404,'الجولة غير موجودة');
      return work(tx,visit,c);
    },{isolationLevel:'Serializable',maxWait:10000,timeout:20000});
  }catch(err){
    if(err.code==='P2034'||err.code==='P2025')throw new HttpError(409,'تغيرت الجولة، أعد المحاولة');
    throw err;
  }
}
async function adminEditVisit(user,id,payload){
  const data={};
  if(payload.visitDate!==undefined){
    data.visitDate=asDate(payload.visitDate);
    if(data.visitDate.getTime()>Date.now())throw new HttpError(400,'تاريخ الجولة لا يمكن أن يكون مستقبلياً');
  }
  if(payload.note!==undefined){
    if(payload.note!==null&&(typeof payload.note!=='string'||payload.note.length>2000))
      throw new HttpError(400,'ملاحظة الجولة غير صالحة');
    data.note=payload.note?.trim()||null;
  }
  return adminVisitTransaction(user,id,async(tx,visit,c)=>{
    const updated=await tx.visit.update({where:{id},data,select:visitHistorySelect});
    await tx.auditLog.create({data:{companyId:c,actorId:user.id,action:'UPDATE',entity:'VISIT',entityId:id}});
    return listVisit(updated);
  },true);
}
async function adminDeleteVisit(user,id){
  return adminVisitTransaction(user,id,async(tx,visit,c)=>{
    // Reverse only actual recorded consumption, not quantities on legacy tours.
    const movements=await tx.sampleMovement.findMany({where:{companyId:c,visitId:id,
      OR:[{movementType:'VISIT_CONSUMPTION',sourceType:'REP',sourceId:visit.repId},
        {movementType:'VISIT_REVERSAL',targetType:'REP',targetId:visit.repId}]}});
    const net=new Map();
    for(const m of movements)net.set(m.productId,(net.get(m.productId)||0)+
      (m.movementType==='VISIT_CONSUMPTION'?m.quantity:-m.quantity));
    for(const [productId,quantity] of net)if(quantity>0)await moveSampleStock(tx,{companyId:c,productId,
      from:null,to:{type:'REP',id:visit.repId},quantity,actorId:user.id,
      movementType:'VISIT_REVERSAL',visitId:id});
    await tx.visit.delete({where:{id}}); // DB cascades targets and products.
    await tx.auditLog.createMany({data:[
      {companyId:c,actorId:user.id,action:'DELETE',entity:'VISIT',entityId:id},
      {companyId:c,actorId:user.id,action:'DELETE',entity:'VISIT_CLIENT_ID',entityId:visit.clientVisitId}
    ]});
    return {id,deleted:true};
  });
}
module.exports={submitVisit,listVisit,include,visitHistorySelect,adminEditVisit,adminDeleteVisit};
