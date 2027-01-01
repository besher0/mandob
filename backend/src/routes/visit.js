'use strict';
const {prisma,HttpError,requireRole,visitScope,asDate,requireString,safeInt}=require('../auth');
const {submitVisit,listVisit,visitHistorySelect,adminEditVisit,adminDeleteVisit}=require('../visit-service');
const {validId,requireCompany}=require('../route-helpers');
const {checkedInput}=require('../request-validation');
const {visitEditOptions,editVisitContent}=require('../visit-edit-service');

function registerVisitRoutes(route){
  route('get','/api/visits',async(req,res)=>{
    requireCompany(req);
    const take=safeInt(req.query.limit??100,'limit',1,200);
    const offset=safeInt(req.query.offset??0,'offset',0,100000);
    const where=visitScope(req.user),q=req.query||{};
    if(q.teamId!==undefined||q.governorate!==undefined){
      requireRole(req.user,['COMPANY_ADMIN']);
      if(q.teamId!==undefined)where.teamIdAtVisit=validId(q.teamId);
      if(q.governorate!==undefined){
        const city=requireString(q.governorate,'المحافظة',120);
        where.targets={some:{areaAtVisit:{OR:[{city},{province:{name:city}}]}}};
      }
    }
    if(q.type!==undefined){
      if(!['DOCTOR','PHARMACY','HOSPITAL'].includes(q.type))
        throw new HttpError(400,'نوع الجولة غير صحيح');
      where.type=q.type;
    }
    if(q.repId!==undefined){
      const id=validId(q.repId);
      if(req.user.role==='REP'&&id!==req.user.id)
        throw new HttpError(403,'لا يمكنك عرض جولات مندوب آخر');
      where.repId=id;
    }
    if(q.areaId!==undefined)
      where.targets={some:{...where.targets?.some,areaIdAtVisit:validId(q.areaId)}};
    if(q.search!==undefined){
      const query=requireString(q.search,'search',100);
      const match={contains:query,mode:'insensitive'};
      where.AND=[{OR:[
        {rep:{name:match}},
        {targets:{some:{doctor:{name:match}}}},
        {targets:{some:{pharmacy:{name:match}}}},
        {targets:{some:{hospital:{name:match}}}},
        {targets:{some:{areaAtVisit:{name:match}}}}
      ]}];
    }
    if(q.from!==undefined||q.to!==undefined){
      const from=q.from===undefined?null:asDate(q.from);
      const to=q.to===undefined?null:asDate(q.to);
      if(from&&to&&from>to)throw new HttpError(400,'فترة الجولة غير صحيحة');
      where.visitDate={...(from?{gte:from}:{}),...(to?{lte:to}:{})};
    }
    const visits=await prisma.visit.findMany({
      where,
      orderBy:[{visitDate:'desc'},{createdAt:'desc'},{id:'desc'}],
      skip:offset,take,select:visitHistorySelect
    });
    res.json(visits.map(listVisit));
  });
  route('get','/api/visits/:id/edit-options',async(req,res)=>{
    res.json(await visitEditOptions(req.user,validId(req.params.id)));
  });
  route('patch','/api/visits/:id/content',async(req,res)=>{
    checkedInput(req.body,['targetIds','areaByTarget','targetSamples']);
    res.json(await editVisitContent(req.user,validId(req.params.id),req.body));
  });
  route('patch','/api/visits/:id',async(req,res)=>{
    requireRole(req.user,['COMPANY_ADMIN','TEAM_MANAGER']);
    checkedInput(req.body,['visitDate','note']);
    res.json(await adminEditVisit(req.user,validId(req.params.id),req.body));
  });
  route('delete','/api/visits/:id',async(req,res)=>{
    requireRole(req.user,['COMPANY_ADMIN']);
    res.json(await adminDeleteVisit(req.user,validId(req.params.id)));
  });
  route('post','/api/visits',async(req,res)=>{
    requireRole(req.user,['REP']);
    checkedInput(req.body,['clientVisitId','type','visitDate','targetIds','areaByTarget','products','targetSamples','note','productManagerNote','location']);
    const result=await submitVisit(req.user,req.body);
    res.status(result.duplicate?200:201).json(result);
  });
}
module.exports={registerVisitRoutes};
