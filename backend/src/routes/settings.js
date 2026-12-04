'use strict';
const {prisma,HttpError,companyId,scope,asDate,safeInt}=require('../auth');
const {formatDate,requireCompany}=require('../route-helpers');
const {cycleBounds,storeDoctorGoal}=require('../doctor-goal-service');
const {checkedPatch}=require('../request-validation');
const {ADMIN,onlyCompany,auditWrite}=require('../route-policy');

function registerSettingsRoutes(route){
  // Real persisted cycle history for the company-admin V2 cycles table.
  // The configured cycle is shown separately only when it has not yet been
  // recorded in the history table (older imported company settings).
  route('get','/api/company/cycles',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    const limit=safeInt(req.query?.limit??30,'limit',1,100);
    const offset=safeInt(req.query?.offset??0,'offset',0,100000);
    const [settings,rows]=await Promise.all([
      prisma.companySettings.findUnique({where:{companyId:c},
        select:{cycleStart:true,cycleEnd:true}}),
      prisma.cycle.findMany({where:{companyId:c},
        orderBy:[{startDate:'desc'},{endDate:'desc'},{id:'desc'}],
        take:limit+1,skip:offset,select:{id:true,startDate:true,endDate:true}}
      )
    ]);
    const current=settings?.cycleStart&&settings?.cycleEnd?{
      startDate:formatDate(settings.cycleStart),endDate:formatDate(settings.cycleEnd)}:null;
    // The configured cycle may exist on a later page. Check the entire
    // company history before adding a settings-only row to page one.
    const savedCurrent=current&&offset===0?await prisma.cycle.findFirst({
      where:{companyId:c,startDate:settings.cycleStart,endDate:settings.cycleEnd},
      select:{id:true}
    }):null;
    const todayUtc=new Date().toISOString().slice(0,10);
    const items=rows.slice(0,limit).map(row=>{
      const startDate=formatDate(row.startDate),endDate=formatDate(row.endDate);
      const active=Boolean(current&&current.startDate===startDate&&
        current.endDate===endDate);
      return {id:row.id,name:'سايكل '+startDate,
        startDate,endDate,current:active,status:active?'الحالي':
          todayUtc<startDate?'قادم':'منتهي'};
    });
    const configuredCurrent=current&&!savedCurrent&&offset===0?{
      id:null,name:'السايكل الحالي',...current,current:true,status:'الحالي',
      source:'SETTINGS'}:null;
    res.json({items:configuredCurrent?[configuredCurrent,...items]:items,
      hasMore:rows.length>limit,offset,limit});
  });

  route('get','/api/settings',async(req,res)=>{
    const c=requireCompany(req);
    res.json(await prisma.companySettings.findUnique({where:{companyId:c}}) || {
      companyId:c,frequencyA:4,frequencyB:2,frequencyC:1,annualLeaveBalance:12,workingDays:[0,1,2,3,4,6]});
  });
  route('patch','/api/settings',async(req,res)=>{
    const c=onlyCompany(req,ADMIN),p=checkedPatch(req.body,[
      'frequencyA','frequencyB','frequencyC','annualLeaveBalance',
      'cycleStart','cycleEnd','workingDays','targetACoverage','managerInstructions'
    ]),data={};
    for(const [key,label,max] of [['frequencyA','frequencyA',30],['frequencyB','frequencyB',30],
      ['frequencyC','frequencyC',30],['annualLeaveBalance','annualLeaveBalance',365]]) {
      if(p[key]!==undefined)data[key]=safeInt(p[key],label,key==='annualLeaveBalance'?0:1,max);
    }
    if(p.targetACoverage!==undefined)
      data.targetACoverage=safeInt(p.targetACoverage,'targetACoverage',0,100);
    if(p.managerInstructions!==undefined){
      if(p.managerInstructions!==null&&
        (typeof p.managerInstructions!=='string'||p.managerInstructions.length>1000))
        throw new HttpError(400,'تعليمات المدير طويلة جداً');
      data.managerInstructions=p.managerInstructions?.trim()||null;
    }
    if(p.cycleStart!==undefined)data.cycleStart=p.cycleStart===null?null:asDate(p.cycleStart);
    if(p.cycleEnd!==undefined)data.cycleEnd=p.cycleEnd===null?null:asDate(p.cycleEnd);
    if(p.workingDays!==undefined){
      if(!Array.isArray(p.workingDays)||p.workingDays.some(d=>!Number.isInteger(d)||d<0||d>6))
        throw new HttpError(400,'أيام العمل غير صحيحة');
      data.workingDays=[...new Set(p.workingDays)];
    }
    const settings=await auditWrite(req.user,'UPDATE','SETTINGS',c,async(tx)=>{
      // Validate the resulting persisted date interval, not only dates sent in this PATCH.
      const current=await tx.companySettings.findUnique({where:{companyId:c}});
      const start=data.cycleStart!==undefined?data.cycleStart:current?.cycleStart;
      const end=data.cycleEnd!==undefined?data.cycleEnd:current?.cycleEnd;
      if(start&&end&&end<start)throw new HttpError(400,'نهاية الدورة قبل بدايتها');
      if(current?.cycleStart&&current?.cycleEnd)await tx.cycle.upsert({
        where:{companyId_startDate_endDate:{
          companyId:c,startDate:current.cycleStart,endDate:current.cycleEnd
        }},
        update:{},create:{companyId:c,startDate:current.cycleStart,endDate:current.cycleEnd}
      });
      if(start&&end)await tx.cycle.upsert({
        where:{companyId_startDate_endDate:{companyId:c,startDate:start,endDate:end}},
        update:{},create:{companyId:c,startDate:start,endDate:end}
      });
      return tx.companySettings.upsert({
        where:{companyId:c},update:data,create:{companyId:c,...data}
      });
    },{isolationLevel:'Serializable'});
    res.json(settings);
  });
  // Goals are owned by either the team or the representative, per doctor and
  // configured cycle. No write touches Visit, VisitTarget, or historical team IDs.
  route('get','/api/doctor-goals',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    const settings=await prisma.companySettings.findUnique({where:{companyId:c}});
    const {start,end}=cycleBounds(settings);
    const goals=await prisma.doctorVisitGoal.findMany({
      where:{companyId:c,cycleStart:start,cycleEnd:end},
      include:{doctor:{select:{id:true,name:true,specialty:true,active:true}}},
      orderBy:[{scope:'asc'},{ownerId:'asc'},{doctorId:'asc'}],take:5001
    });
    if(goals.length>5000)throw new HttpError(413,'عدد الأهداف كبير جداً');
    res.json({cycleStart:start.toISOString().slice(0,10),
      cycleEnd:end.toISOString().slice(0,10),goals});
  });
  route('put','/api/doctor-goals',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    const result=await auditWrite(req.user,
      req.body?.target===null?'DELETE':'UPSERT','DOCTOR_GOAL',
      v=>v.id,tx=>storeDoctorGoal(tx,c,req.body),
      {isolationLevel:'Serializable'});
    res.json(result);
  });
}
module.exports={registerSettingsRoutes};
