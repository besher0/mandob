'use strict';
const {Prisma}=require('@prisma/client');
const {prisma,HttpError,requireRole,companyId,asDate,safeInt}=require('./auth');
const {validId,formatDate}=require('./route-helpers');
const {checkedInput}=require('./request-validation');
const {canReadSubmittedReport,calculateRepReport,countRepReportTargets}=require('./rep-report-service');
const {visitReport,exportVisitsXlsx}=require('./report-service');
const {withSpreadsheetWork}=require('./spreadsheet-limiter');

function registerReportRoutes(route,auditWrite){
  route('get','/api/rep-report',async(req,res)=>{
    if(req.query.view!==undefined){
      if(req.query.view!=='target-count'||req.query.details==='true')
        throw new HttpError(400,'نوع عرض التقرير غير صالح');
      return res.json(await countRepReportTargets(req.user,req.query));
    }
    res.json(await calculateRepReport(req.user,req.query,req.query?.details==='true'));
  });
  route('post','/api/rep-reports',async(req,res)=>{
    requireRole(req.user,['REP']);
    checkedInput(req.body,['from','to']);
    const snapshot=await calculateRepReport(req.user,req.body,true);
    const saved=await auditWrite(req.user,'SUBMIT','REP_REPORT',row=>row.id,tx=>
      tx.repReportSubmission.create({data:{
        companyId:companyId(req.user),repId:req.user.id,
        teamIdAtSubmission:req.user.teamId||null,
        fromDate:asDate(snapshot.from),toDate:asDate(snapshot.to),snapshot
      }}));
    res.status(201).json({id:saved.id,createdAt:saved.createdAt});
  });
  route('get','/api/rep-reports',async(req,res)=>{
    requireRole(req.user,['REP','TEAM_MANAGER','COMPANY_ADMIN']);
    const where={companyId:companyId(req.user)};
    if(req.user.role==='REP')where.repId=req.user.id;
    if(req.user.role==='TEAM_MANAGER')
      where.teamIdAtSubmission=req.user.teamId||'__UNASSIGNED__';

    if(req.query.teamId!==undefined||req.query.repId!==undefined||req.query.governorate!==undefined){
      requireRole(req.user,['COMPANY_ADMIN']);
      if(req.query.teamId!==undefined)where.teamIdAtSubmission=validId(req.query.teamId);
      if(req.query.repId!==undefined)where.repId=validId(req.query.repId);
      if(req.query.governorate!==undefined){
        const city=req.query.governorate;
        if(typeof city!=='string'||!city.trim()||city.length>120)throw new HttpError(400,'المحافظة غير صالحة');
        const teams=await prisma.team.findMany({where:{companyId:where.companyId,province:{name:city}},select:{id:true}});
        const teamIds=teams.map(team=>team.id);
        where.AND=[{OR:[{teamIdAtSubmission:{in:teamIds}},{teamIdAtSubmission:null,rep:{repAreas:{some:{area:{OR:[{city},{province:{name:city}}]}}}}}]}];
      }
    }
    // Apply submission filters before pagination, including the cursor lookup.
    const {submittedFrom,submittedTo,repName}=req.query;
    if(submittedFrom!==undefined||submittedTo!==undefined||repName!==undefined){
      requireRole(req.user,['TEAM_MANAGER','COMPANY_ADMIN']);
      if(repName!==undefined){
        if(typeof repName!=='string'||!repName.trim()||repName.length>120)
          throw new HttpError(400,'اسم المندوب غير صالح');
        where.rep={name:{contains:repName.trim(),mode:'insensitive'}};
      }
      if(submittedFrom!==undefined||submittedTo!==undefined){
        const from=submittedFrom===undefined?null:asDate(submittedFrom);
        const to=submittedTo===undefined?null:asDate(submittedTo);
        if(from&&to&&from>to)throw new HttpError(400,'تاريخ النهاية يسبق البداية');
        where.createdAt={...(from?{gte:from}:{}),...(to?{lt:new Date(to.getTime()+86400000)}:{})};
      }
    }
    // Preserve the old array response for existing company/manager screens.
    // The REP history opts in to a stable keyset cursor (createdAt,id) so
    // newly submitted reports cannot shift pages and skip/duplicate rows.
    const paginated=req.query.paginated==='true';
    if(req.query.paginated!==undefined&&!paginated)
      throw new HttpError(400,'صيغة تصفح التقارير غير صحيحة');
    if(!paginated&&(req.query.cursor!==undefined||req.query.limit!==undefined))
      throw new HttpError(400,'حدد نمط التصفح للانتقال بين صفحات التقارير');
    const limit=paginated?safeInt(req.query.limit??50,'limit',1,50):50;
    let anchor=null;
    if(req.query.cursor!==undefined){
      const id=validId(req.query.cursor);
      anchor=await prisma.repReportSubmission.findFirst({
        where:{...where,id},select:{id:true,createdAt:true}
      });
      if(!anchor)throw new HttpError(404,'مؤشر التقرير غير موجود ضمن صلاحياتك');
    }
    const scopedWhere=anchor?{...where,OR:[
      {createdAt:{lt:anchor.createdAt}},
      {createdAt:anchor.createdAt,id:{lt:anchor.id}}
    ]}:where;
    const found=await prisma.repReportSubmission.findMany({
      where:scopedWhere,orderBy:[{createdAt:'desc'},{id:'desc'}],
      take:paginated?limit+1:50,
      select:{id:true,repId:true,fromDate:true,toDate:true,createdAt:true,
        rep:{select:{name:true}},teamIdAtSubmission:true}
    });
    const more=paginated&&found.length>limit;
    const submissions=more?found.slice(0,limit):found;
    // The persisted snapshot may contain thousands of visit rows. Read only
    // two numeric JSON fields for the cards, never the entire snapshot.
    const totals=submissions.length?await prisma.$queryRaw`
      SELECT "id",
        COALESCE((snapshot->>'totalTargets')::integer,0) AS "totalTargets",
        COALESCE((snapshot->>'tours')::integer,0) AS "tours"
      FROM "RepReportSubmission"
      WHERE "id" IN (${Prisma.join(submissions.map(row=>row.id))})
        AND "companyId" = ${companyId(req.user)}
    `:[];
    const totalsById=new Map(totals.map(row=>[row.id,row]));
    const items=submissions.map(row=>({
      id:row.id,from:formatDate(row.fromDate),to:formatDate(row.toDate),
      createdAt:row.createdAt,repId:row.repId,repName:row.rep.name,
      teamIdAtSubmission:row.teamIdAtSubmission,
      totalTargets:totalsById.get(row.id)?.totalTargets??0,
      tours:totalsById.get(row.id)?.tours??0
    }));
    res.json(paginated?{items,nextCursor:more?submissions.at(-1).id:null}:items);
  });
  route('get','/api/rep-reports/:id',async(req,res)=>{
    requireRole(req.user,['REP','TEAM_MANAGER','COMPANY_ADMIN']);
    const id=validId(req.params.id);
    const submitted=await prisma.repReportSubmission.findFirst({
      where:{id,companyId:companyId(req.user)},
      include:{rep:{select:{name:true}}}
    });
    if(!canReadSubmittedReport(req.user,submitted))
      throw new HttpError(404,'التقرير غير موجود');
    res.json({id:submitted.id,createdAt:submitted.createdAt,
      repName:submitted.rep.name,snapshot:submitted.snapshot});
  });

  route('get','/api/reports/visits',async(req,res)=>{
    if(req.query.view!==undefined&&req.query.view!=='area-targets')
      throw new HttpError(400,'نوع عرض التقرير غير صالح');
    res.json(await visitReport(req.user,req.query,{areaTargetsOnly:req.query.view==='area-targets'}));
  });
  route('get','/api/reports/visits.xlsx',async(req,res)=>{
    const {report,data}=await withSpreadsheetWork(async()=>{
      const report=await visitReport(req.user,req.query);
      return {report,data:await exportVisitsXlsx(report)};
    });
    res.setHeader('Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition',
      'attachment; filename="mandob-visits-'+report.from+'-to-'+report.to+'.xlsx"');
    res.send(Buffer.from(data));
  });
}
module.exports={registerReportRoutes};
