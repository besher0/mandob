'use strict';
const {prisma,HttpError,requireRole,companyId,scope,asDate,requireString,safeInt}=require('./auth');
const {submitLeave,reviewLeave}=require('./leave-service');
const {workingDaysWithin}=require('./domain');
const {validId,formatDate,requireCompany}=require('./route-helpers');
const {checkedPatch,checkedInput}=require('./request-validation');
const MANAGEMENT=['COMPANY_ADMIN','TEAM_MANAGER'];

function registerLeaveRoutes(route){
  route('get','/api/rep-leave-balance',async(req,res)=>{
    requireRole(req.user,['REP']);
    const company=companyId(req.user);
    const year=new Date().getUTCFullYear();
    const start=new Date(Date.UTC(year,0,1));
    const end=new Date(Date.UTC(year,11,31));
    const [rep,settings,approved]=await Promise.all([
      prisma.user.findFirst({where:{id:req.user.id,companyId:company,role:'REP',active:true},
        select:{annualLeaveBalance:true}}),
      prisma.companySettings.findUnique({where:{companyId:company},
        select:{workingDays:true}}),
      prisma.leaveRequest.findMany({
        where:{companyId:company,repId:req.user.id,type:'سنوية',status:'APPROVED',
          fromDate:{lte:end},toDate:{gte:start}},
        select:{fromDate:true,toDate:true}
      })
    ]);
    if(!rep)throw new HttpError(403,'حساب المندوب غير نشط');
    const days=settings?.workingDays||[0,1,2,3,4,6];
    const used=approved.reduce((sum,leave)=>sum+
      (workingDaysWithin(formatDate(leave.fromDate),formatDate(leave.toDate),days).get(year)||0),0);
    res.json({year,annual:rep.annualLeaveBalance,used,
      remaining:Math.max(0,rep.annualLeaveBalance-used)});
  });
  route('get','/api/leaves',async(req,res)=>{
    requireCompany(req);
    const take=safeInt(req.query.limit??200,'limit',1,200);
    const offset=safeInt(req.query.offset??0,'offset',0,100000);
    const where=scope(req.user),q=req.query||{};
    if(q.status!==undefined){
      if(!['PENDING','APPROVED','REJECTED'].includes(q.status))
        throw new HttpError(400,'حالة الإجازة غير صحيحة');
      where.status=q.status;
    }
    if(q.repId!==undefined){
      const id=validId(q.repId);
      if(req.user.role==='REP'&&id!==req.user.id)
        throw new HttpError(403,'لا يمكنك عرض إجازات مندوب آخر');
      where.repId=id;
    }
    if(q.search!==undefined){
      const name=requireString(q.search,'اسم المندوب',100);
      where.AND=[{rep:{name:{contains:name,mode:'insensitive'}}}];
    }
    if(q.from!==undefined||q.to!==undefined){
      const from=q.from===undefined?null:asDate(q.from);
      const to=q.to===undefined?null:asDate(q.to);
      if(from&&to&&from>to)throw new HttpError(400,'فترة الإجازة غير صحيحة');
      // Include requests whose leave interval intersects the selected window.
      if(from)where.toDate={gte:from};
      if(to)where.fromDate={lte:to};
    }
    const leaves=await prisma.leaveRequest.findMany({
      where,skip:offset,take,
      orderBy:[{createdAt:'desc'},{id:'desc'}],
      include:{rep:{select:{id:true,name:true,teamId:true}},
        attachment:{select:{fileName:true,mimeType:true,byteLength:true}}}
    });
    res.json(leaves.map(l=>({...l,repName:l.rep?.name||'—',
      fromDate:formatDate(l.fromDate),toDate:formatDate(l.toDate)})));
  });
  route('post','/api/leaves',async(req,res)=>{
    requireRole(req.user,['REP']);
    checkedInput(req.body,['type','fromDate','toDate','reason','attachment']);
    const leave=await submitLeave(req.user,req.body);
    res.status(201).json({id:leave.id,status:leave.status});
  });
  route('get','/api/leaves/:id/attachment',async(req,res)=>{
    requireRole(req.user,['REP','TEAM_MANAGER','COMPANY_ADMIN']);
    const id=validId(req.params.id);
    const row=await prisma.leaveRequest.findFirst({
      where:{...scope(req.user),id},select:{
        attachment:{select:{fileName:true,mimeType:true,byteLength:true,data:true}}
      }
    });
    if(!row?.attachment)throw new HttpError(404,'المرفق غير موجود');
    res.setHeader('Content-Type',row.attachment.mimeType);
    res.setHeader('Content-Length',row.attachment.byteLength);
    res.setHeader('Content-Disposition',
      'attachment; filename="leave-attachment"; filename*=UTF-8\'\''+
      encodeURIComponent(row.attachment.fileName));
    res.setHeader('X-Content-Type-Options','nosniff');
    res.send(Buffer.from(row.attachment.data));
  });
  route('patch','/api/leaves/:id/status',async(req,res)=>{
    requireRole(req.user,MANAGEMENT);
    checkedPatch(req.body,['status']);
    const id=validId(req.params.id);
    const result=await reviewLeave(req.user,id,req.body?.status);
    res.json(result);
  });
}
module.exports={registerLeaveRoutes};
