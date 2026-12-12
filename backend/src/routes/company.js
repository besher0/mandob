'use strict';
const {prisma,HttpError,requireRole,companyId,scope,visitScope,requireString,hashPasswordAsync,publicUser}=require('../auth');
const {validId,requireCompany}=require('../route-helpers');
const {repFilter,entityFilter,scopedDoctorFilter}=require('../medical-scope');
const {checkedInput}=require('../request-validation');
const {auditWrite}=require('../route-policy');

function registerCompanyRoutes(route){
  // Super-admin can manage the directory of companies and provision isolated company administrators.
  route('get','/api/companies',async(req,res)=>{
    requireRole(req.user,['SUPER_ADMIN']);
    const data=await prisma.company.findMany({include:{_count:{select:{users:true,teams:true,visits:true}}},orderBy:{createdAt:'desc'}});
    res.json(data);
  });
  route('post','/api/companies',async(req,res)=>{
    requireRole(req.user,['SUPER_ADMIN']);
    checkedInput(req.body,['name']);
    const name=requireString(req.body?.name,'company name');
    const company=await auditWrite(req.user,'CREATE','COMPANY',v=>v.id,tx=>tx.company.create({
      data:{name,settings:{create:{}}}
    }));
    res.status(201).json(company);
  });
  route('post','/api/companies/:id/admins',async(req,res)=>{
    requireRole(req.user,['SUPER_ADMIN']);
    checkedInput(req.body,['name','username','password']);
    const id=validId(req.params.id);
    const username=requireString(req.body?.username,'username',150);
    const name=requireString(req.body?.name,'name');
    const passwordHash=await hashPasswordAsync(req.body?.password);
    const company=await prisma.company.findUnique({where:{id}});
    if(!company)throw new HttpError(404,'الشركة غير موجودة');
    const u=await auditWrite(req.user,'CREATE','USER',v=>v.id,tx=>tx.user.create({
      data:{companyId:id,role:'COMPANY_ADMIN',username,name,passwordHash}
    }));
    res.status(201).json({user:publicUser(u)});
  });

  route('get','/api/dashboard',async(req,res)=>{
    const company= requireCompany(req), rwhere=repFilter(req.user), vwhere=visitScope(req.user), lwhere=scope(req.user);
    const doctorWhere=await scopedDoctorFilter(req.user);
    const reportWhere={companyId:company};
    if(req.user.role==='TEAM_MANAGER')
      reportWhere.teamIdAtSubmission=req.user.teamId||'__UNASSIGNED__';
    if(req.user.role==='REP')reportWhere.repId=req.user.id;
    const [reps,doctors,pharmacies,hospitals,visits,leaves,reports]=await Promise.all([
      prisma.user.count({where:rwhere}),
      // Dashboard totals match the default active medical directories.
      // Archived records remain available to company admins via includeArchived.
      prisma.doctor.count({where:{...doctorWhere,active:true}}),
      prisma.pharmacy.count({where:{...entityFilter(req.user),active:true}}),
      prisma.hospital.count({where:{...entityFilter(req.user),active:true}}),
      prisma.visit.count({where:vwhere}),
      prisma.leaveRequest.count({where:{...lwhere,status:'PENDING'}}),
      prisma.repReportSubmission.count({where:reportWhere})
    ]);
    res.json({companyId:company,reps,doctors,pharmacies,hospitals,visits,
      pendingLeaves:leaves,reports});
  });
}
module.exports={registerCompanyRoutes};
