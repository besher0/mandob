'use strict';
const {prisma,HttpError,requireRole,companyId,scope,requireString,safeInt}=require('../auth');
const {validId,requireCompany}=require('../route-helpers');
const {cycleBounds}=require('../doctor-goal-service');
const {teamRepCriteria,entityFilter,scopedDoctorFilter}=require('../medical-scope');
const {previewDoctors,commitDoctors}=require('../doctor-import-service');
const {withSpreadsheetWork}=require('../spreadsheet-limiter');
const {checkedPatch,checkedInput}=require('../request-validation');
const express=require('express');
const {ADMIN,MANAGEMENT,grade,onlyCompany,auditWrite}=require('../route-policy');

const doctorTextFields=['companyClassification','address','availability','detailedAddress',
  'nearestPharmacy','responsibleRepresentative','mobile','landline'];
function doctorText(value){
  if(value===null||value==='')return null;
  if(typeof value!=='string'||value.length>1000)throw new HttpError(400,'الحقل النصي غير صالح');
  return value.trim()||null;
}
function doctorTextData(input){
  return Object.fromEntries(doctorTextFields.filter(key=>input[key]!==undefined)
    .map(key=>[key,doctorText(input[key])]));
}
function registerMedicalRoutes(route,app,wrap){
  // Server-side legacy follow-up filter, applied before pagination. The
  // medical directories must not filter only the current 100 visible rows.
  // For doctors prefer explicit team goals, otherwise cycle A/B/C defaults.
  async function applyManagerMedicalAttention(req,kind,where){
    const status=req.query?.attention;
    if(status===undefined||status==='false')return;
    if(status!=='true')throw new HttpError(400,'فلتر المتابعة غير صحيح');
    requireRole(req.user,['TEAM_MANAGER']);
    if(!req.user.teamId)throw new HttpError(403,'ليس لديك فريق معين');
    const c=companyId(req.user);
    const model=kind==='doctors'?'doctor':kind==='pharmacies'?'pharmacy':'hospital';
    const field=kind==='doctors'?'doctorId':kind==='pharmacies'?'pharmacyId':'hospitalId';
    const select=kind==='doctors'?{id:true,grade:true}:{id:true,target:true};
    const records=await prisma[model].findMany({where,select,take:2001});
    if(records.length>2000)
      throw new HttpError(413,'قائمة الجهات كبيرة جداً، يرجى اختيار منطقة أو البحث أولاً');
    if(!records.length){where.id={in:[]};return}
    const ids=records.map(row=>row.id);
    const settings=await prisma.companySettings.findUnique({where:{companyId:c}});
    const {start,end}=cycleBounds(settings);
    const [counts,goals]=await Promise.all([
      prisma.visitTarget.groupBy({by:[field],where:{
        [field]:{in:ids},
        visit:{companyId:c,teamIdAtVisit:req.user.teamId,
          visitDate:{gte:start,lte:end}}
      },_count:{_all:true}}),
      kind==='doctors'?prisma.doctorVisitGoal.findMany({
        where:{companyId:c,scope:'TEAM',ownerId:req.user.teamId,
          doctorId:{in:ids},cycleStart:start,cycleEnd:end},
        select:{doctorId:true,target:true}}):[]
    ]);
    const visitCounts=new Map(counts.map(row=>[row[field],row._count._all]));
    const teamGoals=new Map(goals.map(goal=>[goal.doctorId,goal.target]));
    where.id={in:records.filter(row=>{
      const goal=kind==='doctors'?teamGoals.get(row.id)??(
        row.grade==='A'?settings?.frequencyA??4:
        row.grade==='B'?settings?.frequencyB??2:settings?.frequencyC??1
      ):row.target;
      const completed=visitCounts.get(row.id)||0;
      return goal>0&&completed/goal<0.5;
    }).map(row=>row.id)};
  }

  route('get','/api/doctors',async(req,res)=>{
    requireCompany(req);
    const q=req.query||{},where=await scopedDoctorFilter(req.user);
    if(q.includeArchived !== undefined && q.includeArchived !== 'true' && q.includeArchived !== 'false')
      throw new HttpError(400,'قيمة includeArchived غير صحيحة');
    if(q.includeArchived==='true' && req.user.role!=='COMPANY_ADMIN')
      throw new HttpError(403,'عرض السجلات المؤرشفة مسموح لمدير الشركة فقط');
    if(q.includeArchived!=='true')where.active=true;
    if(q.grade!==undefined)where.grade=grade(q.grade);
    if(q.specialty!==undefined)where.specialty=requireString(q.specialty,'specialty',120);
    if(q.areaId){const areaId=validId(q.areaId);
      where.AND=[{OR:[{areaId},{doctorAreas:{some:{areaId}}}]}];
    }
    if(q.search!==undefined){
      const search=requireString(q.search,'search',100);
      const match={contains:search,mode:'insensitive'};
      where.AND=[...(where.AND||[]),{OR:[
        {name:match},{specialty:match},{city:match},
        {area:{name:match}},
        {doctorAreas:{some:{area:{name:match}}}}
      ]}];
    }
    await applyManagerMedicalAttention(req,'doctors',where);
    const take=safeInt(q.limit??500,'limit',1,500);
    const skip=safeInt(q.offset??0,'offset',0,100000);
    const doctors=await prisma.doctor.findMany({where,take,skip,
      include:{area:{select:{id:true,name:true}},
        doctorAreas:{include:{area:{select:{id:true,name:true}}}}},
      orderBy:[{name:'asc'},{id:'asc'}]});
    res.json(doctors);
  });
  route('post','/api/doctors',async(req,res)=>{
    const c=onlyCompany(req,MANAGEMENT);
    checkedInput(req.body,['areaId','name','specialty','grade','city',...doctorTextFields]);
    const area=await prisma.area.findFirst({where:{id:validId(req.body?.areaId),companyId:c}});
    if(!area)throw new HttpError(400,'منطقة غير تابعة للشركة');
    if(req.user.role==='TEAM_MANAGER'&&!(await prisma.area.findFirst({
      where:{id:area.id,companyId:c,
        repAreas:{some:{rep:teamRepCriteria(req.user)}}},select:{id:true}})))
      throw new HttpError(403,'إضافة الأطباء متاحة ضمن مناطق فريقك فقط');
    const d=await auditWrite(req.user,'CREATE','DOCTOR',v=>v.id,tx=>tx.doctor.create({
      data:{companyId:c,areaId:area.id,name:requireString(req.body?.name,'name'),
        specialty:requireString(req.body?.specialty,'specialty'),grade:grade(req.body?.grade||'C'),
        city:typeof req.body?.city==='string'?req.body.city.trim():null,
        ...doctorTextData(req.body),
        doctorAreas:{create:{areaId:area.id}}}
    }));
    res.status(201).json(d);
  });
  // XLSX preview is read-only. Only an explicit administrator decision commits rows.
  app.post('/api/doctors/import/preview',
    express.raw({type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',limit:'5mb'}),
    wrap(async(req,res)=>{
      const c=onlyCompany(req,ADMIN);
      res.json(await withSpreadsheetWork(()=>previewDoctors(c,req.body)));
    }));
  route('post','/api/doctors/import/commit',async(req,res)=>{
    onlyCompany(req,ADMIN);
    checkedInput(req.body,['clientImportId','rows']);
    res.json(await commitDoctors(req.user,req.body));
  });
  // Edit descriptive medical fields only. Never change area membership, archive status or identity here.
  // Old visits keep their linked Doctor/Pharmacy/Hospital IDs and immutable tour metadata.
  const editableMedical={
    doctors:{model:'doctor',entity:'DOCTOR',fields:['name','specialty','grade','city',...doctorTextFields]},
    pharmacies:{model:'pharmacy',entity:'PHARMACY',fields:['name','grade','target','kind']},
    hospitals:{model:'hospital',entity:'HOSPITAL',fields:['name','category','specialty','target']}
  };
  function medicalChanges(kind,payload){
    const spec=editableMedical[kind],data={};
    if(!payload||typeof payload!=='object'||Array.isArray(payload))
      throw new HttpError(400,'بيانات التعديل غير صحيحة');
    for(const key of Object.keys(payload)){
      if(!spec.fields.includes(key))throw new HttpError(400,'الحقل غير مسموح بتعديله: '+key);
      if(kind==='doctors'&&doctorTextFields.includes(key))data[key]=doctorText(payload[key]);
      else if(key==='grade')data.grade=grade(payload.grade);
      else if(key==='target')data.target=safeInt(payload.target,'target',1,100);
      else if(key==='city'){
        if(payload.city===null||payload.city==='')data.city=null;
        else data.city=requireString(payload.city,'city',120);
      }
      else data[key]=requireString(payload[key],key,200);
    }
    if(!Object.keys(data).length)throw new HttpError(400,'لا توجد بيانات لتعديلها');
    return data;
  }
  for(const [kind,spec] of Object.entries(editableMedical)){
    route('patch','/api/'+kind+'/:id',async(req,res)=>{
      const c=onlyCompany(req,ADMIN),id=validId(req.params.id);
      const changes=medicalChanges(kind,req.body);
      const updated=await auditWrite(req.user,'UPDATE',spec.entity,id,async tx=>{
        const current=await tx[spec.model].findFirst({where:{id,companyId:c},select:{id:true}});
        if(!current)throw new HttpError(404,'السجل الطبي غير موجود');
        return tx[spec.model].update({where:{id},data:changes});
      },{isolationLevel:'Serializable'});
      res.json(updated);
    });
  }
  // Legacy team manager edit controls: descriptive fields only, and only
  // entities exclusively visible in areas assigned to the manager's own team.
  // A record shared with other teams must be edited centrally by company admin.
  route('patch','/api/manager/medical/:kind/:id',async(req,res)=>{
    requireRole(req.user,['TEAM_MANAGER']);
    const c=companyId(req.user),kind=req.params.kind,id=validId(req.params.id);
    if(!Object.prototype.hasOwnProperty.call(editableMedical,kind))
      throw new HttpError(400,'نوع الجهة غير معروف');
    const spec=editableMedical[kind],changes=medicalChanges(kind,req.body);
    const record=await auditWrite(req.user,'UPDATE',spec.entity,id,async tx=>{
      const current=await tx[spec.model].findFirst({
        where:{id,companyId:c,active:true},
        select:kind==='doctors'?{id:true,areaId:true,
          doctorAreas:{select:{areaId:true}}}:{id:true,areaId:true}
      });
      if(!current)throw new HttpError(404,'الجهة غير موجودة');
      const areaIds=[...new Set([current.areaId,
        ...(current.doctorAreas||[]).map(link=>link.areaId)])];
      const members=await tx.repArea.findMany({where:{
        areaId:{in:areaIds},rep:{companyId:c,role:'REP'}
      },select:{areaId:true,rep:{select:{teamId:true}}}});
      const ownTeam=req.user.teamId;
      if(!ownTeam||areaIds.some(areaId=>
        !members.some(link=>link.areaId===areaId&&link.rep.teamId===ownTeam)||
        members.some(link=>link.areaId===areaId&&link.rep.teamId!==ownTeam)))
        throw new HttpError(403,
          'هذه الجهة موجودة في مناطق مشتركة أو خارج فريقك؛ تعديلها من مدير الشركة');
      return tx[spec.model].update({where:{id},data:changes});
    },{isolationLevel:'Serializable'});
    res.json(record);
  });
  // Archiving changes doctor status only; all existing VisitTarget references survive.
  route('patch','/api/doctors/:id/status',async(req,res)=>{
    const c=onlyCompany(req,ADMIN),id=validId(req.params.id);
    checkedPatch(req.body,['active']);
    const active=req.body?.active;
    if(typeof active!=='boolean')throw new HttpError(400,'active يجب أن تكون true أو false');
    const doctor=await auditWrite(req.user,active?'RESTORE':'ARCHIVE','DOCTOR',id,async(tx)=>{
      const found=await tx.doctor.findFirst({where:{id,companyId:c},select:{id:true,active:true}});
      if(!found)throw new HttpError(404,'الطبيب غير موجود');
      if(found.active===active)return null;
      return tx.doctor.update({where:{id},data:{active}});
    },{isolationLevel:'Serializable'});
    // On no-op, the audit trail still captures the explicitly requested action.
    const result=doctor||await prisma.doctor.findFirst({where:{id,companyId:c}});
    res.json(result);
  });
  route('get','/api/pharmacies',async(req,res)=>{
    requireCompany(req);
    const q=req.query||{},where={...entityFilter(req.user)};
    // Tighten the already-authorized scope to one area for the legacy area
    // detail tabs. Never replace the existing company/rep visibility filters.
    if(q.areaId!==undefined)where.areaId=validId(q.areaId);
    if(q.includeArchived!==undefined && q.includeArchived!=='true' && q.includeArchived!=='false')
      throw new HttpError(400,'قيمة includeArchived غير صحيحة');
    if(q.includeArchived==='true'&&req.user.role!=='COMPANY_ADMIN')
      throw new HttpError(403,'عرض السجلات المؤرشفة مسموح لمدير الشركة فقط');
    if(q.includeArchived!=='true')where.active=true;
    if(q.grade!==undefined)where.grade=grade(q.grade);
    if(q.search!==undefined){
      const match={contains:requireString(q.search,'search',100),mode:'insensitive'};
      where.AND=[{OR:[{name:match},{kind:match},{area:{name:match}}]}];
    }
    await applyManagerMedicalAttention(req,'pharmacies',where);
    const take=safeInt(q.limit??500,'limit',1,500);
    const skip=safeInt(q.offset??0,'offset',0,100000);
    res.json(await prisma.pharmacy.findMany({where,take,skip,include:{area:true},
      orderBy:[{name:'asc'},{id:'asc'}]}));
  });
  route('post','/api/pharmacies',async(req,res)=>{
    const c=onlyCompany(req,MANAGEMENT);
    checkedInput(req.body,['areaId','name','grade','target','kind']);
    const areaId=validId(req.body?.areaId);
    if(!await prisma.area.findFirst({where:{id:areaId,companyId:c}}))throw new HttpError(400,'منطقة غير صحيحة');
    if(req.user.role==='TEAM_MANAGER'&&!(await prisma.area.findFirst({
      where:{id:areaId,companyId:c,repAreas:{some:{rep:teamRepCriteria(req.user)}}},
      select:{id:true}})))
      throw new HttpError(403,'إضافة الصيدليات متاحة ضمن مناطق فريقك فقط');
    const p=await auditWrite(req.user,'CREATE','PHARMACY',v=>v.id,tx=>tx.pharmacy.create({
      data:{companyId:c,areaId,
        name:requireString(req.body?.name,'name'),grade:grade(req.body?.grade||'A'),
        target:safeInt(req.body?.target??4,'target',1,100),
        kind:typeof req.body?.kind==='string'?req.body.kind.trim():'مستقلة'}
    }));
    res.status(201).json(p);
  });
  route('patch','/api/pharmacies/:id/status',async(req,res)=>{
    const c=onlyCompany(req,ADMIN),id=validId(req.params.id);
    checkedPatch(req.body,['active']);
    const active=req.body?.active;
    if(typeof active!=='boolean')throw new HttpError(400,'active يجب أن تكون true أو false');
    const record=await auditWrite(req.user,active?'RESTORE':'ARCHIVE','PHARMACY',id,async(tx)=>{
      const found=await tx.pharmacy.findFirst({where:{id,companyId:c},select:{id:true,active:true}});
      if(!found)throw new HttpError(404,'السجل غير موجود');
      if(found.active===active)return null;
      return tx.pharmacy.update({where:{id},data:{active}});
    },{isolationLevel:'Serializable'});
    res.json(record||await prisma.pharmacy.findFirst({where:{id,companyId:c}}));
  });
  route('get','/api/hospitals',async(req,res)=>{
    requireCompany(req);
    const q=req.query||{},where={...entityFilter(req.user)};
    // Tighten the already-authorized scope to one area for the legacy area
    // detail tabs. Never replace the existing company/rep visibility filters.
    if(q.areaId!==undefined)where.areaId=validId(q.areaId);
    if(q.includeArchived!==undefined && q.includeArchived!=='true' && q.includeArchived!=='false')
      throw new HttpError(400,'قيمة includeArchived غير صحيحة');
    if(q.includeArchived==='true'&&req.user.role!=='COMPANY_ADMIN')
      throw new HttpError(403,'عرض السجلات المؤرشفة مسموح لمدير الشركة فقط');
    if(q.includeArchived!=='true')where.active=true;
    if(q.category!==undefined)where.category=requireString(q.category,'category',120);
    if(q.search!==undefined){
      const match={contains:requireString(q.search,'search',100),mode:'insensitive'};
      where.AND=[{OR:[
        {name:match},{category:match},{specialty:match},{area:{name:match}}
      ]}];
    }
    await applyManagerMedicalAttention(req,'hospitals',where);
    const take=safeInt(q.limit??500,'limit',1,500);
    const skip=safeInt(q.offset??0,'offset',0,100000);
    res.json(await prisma.hospital.findMany({where,take,skip,include:{area:true},
      orderBy:[{name:'asc'},{id:'asc'}]}));
  });
  route('post','/api/hospitals',async(req,res)=>{
    const c=onlyCompany(req,MANAGEMENT);
    checkedInput(req.body,['areaId','name','category','specialty','target']);
    const areaId=validId(req.body?.areaId);
    if(!await prisma.area.findFirst({where:{id:areaId,companyId:c}}))throw new HttpError(400,'منطقة غير صحيحة');
    if(req.user.role==='TEAM_MANAGER'&&!(await prisma.area.findFirst({
      where:{id:areaId,companyId:c,repAreas:{some:{rep:teamRepCriteria(req.user)}}},
      select:{id:true}})))
      throw new HttpError(403,'إضافة المشافي متاحة ضمن مناطق فريقك فقط');
    const h=await auditWrite(req.user,'CREATE','HOSPITAL',v=>v.id,tx=>tx.hospital.create({
      data:{companyId:c,areaId,
        name:requireString(req.body?.name,'name'),
        category:requireString(req.body?.category||'خاص','category'),
        specialty:requireString(req.body?.specialty||'عام','specialty'),
        target:safeInt(req.body?.target??4,'target',1,100)}
    }));
    res.status(201).json(h);
  });
  route('patch','/api/hospitals/:id/status',async(req,res)=>{
    const c=onlyCompany(req,ADMIN),id=validId(req.params.id);
    checkedPatch(req.body,['active']);
    const active=req.body?.active;
    if(typeof active!=='boolean')throw new HttpError(400,'active يجب أن تكون true أو false');
    const record=await auditWrite(req.user,active?'RESTORE':'ARCHIVE','HOSPITAL',id,async(tx)=>{
      const found=await tx.hospital.findFirst({where:{id,companyId:c},select:{id:true,active:true}});
      if(!found)throw new HttpError(404,'السجل غير موجود');
      if(found.active===active)return null;
      return tx.hospital.update({where:{id},data:{active}});
    },{isolationLevel:'Serializable'});
    res.json(record||await prisma.hospital.findFirst({where:{id,companyId:c}}));
  });
}
module.exports={registerMedicalRoutes};
