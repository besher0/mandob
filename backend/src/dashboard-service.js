'use strict';
const {prisma,companyId,scope,visitScope}=require('./auth');
const {repFilter,entityFilter,scopedDoctorFilter}=require('./medical-scope');

// Only company admins have the simple company-wide predicates. The other
// roles retain the existing Prisma authorization filters exactly.
async function getDashboard(user,{compactCompany=true}={}){
  const company=companyId(user),rwhere=repFilter(user),vwhere=visitScope(user),lwhere=scope(user);
  if(compactCompany&&user.role==='COMPANY_ADMIN'){
    const [row]=await prisma.$queryRaw`
      SELECT
        (SELECT COUNT(*) FROM "User" WHERE "companyId"=${company} AND "role"='REP') AS "reps",
        (SELECT COUNT(*) FROM "Doctor" WHERE "companyId"=${company} AND "active"=true) AS "doctors",
        (SELECT COUNT(*) FROM "Pharmacy" WHERE "companyId"=${company} AND "active"=true) AS "pharmacies",
        (SELECT COUNT(*) FROM "Hospital" WHERE "companyId"=${company} AND "active"=true) AS "hospitals",
        (SELECT COUNT(*) FROM "Visit" WHERE "companyId"=${company}) AS "visits",
        (SELECT COUNT(*) FROM "LeaveRequest" WHERE "companyId"=${company} AND "status"='PENDING') AS "pendingLeaves",
        (SELECT COUNT(*) FROM "RepReportSubmission" WHERE "companyId"=${company}) AS "reports"
    `;
    return {companyId:company,...Object.fromEntries(Object.entries(row).map(([k,v])=>[k,Number(v)]))};
  }
  const doctorWhere=await scopedDoctorFilter(user);
  const reportWhere={companyId:company};
  if(user.role==='TEAM_MANAGER')reportWhere.teamIdAtSubmission=user.teamId||'__UNASSIGNED__';
  if(user.role==='REP')reportWhere.repId=user.id;
  const [reps,doctors,pharmacies,hospitals,visits,leaves,reports]=await Promise.all([
    prisma.user.count({where:rwhere}),
    prisma.doctor.count({where:{...doctorWhere,active:true}}),
    prisma.pharmacy.count({where:{...entityFilter(user),active:true}}),
    prisma.hospital.count({where:{...entityFilter(user),active:true}}),
    prisma.visit.count({where:vwhere}),
    prisma.leaveRequest.count({where:{...lwhere,status:'PENDING'}}),
    prisma.repReportSubmission.count({where:reportWhere})
  ]);
  return {companyId:company,reps,doctors,pharmacies,hospitals,visits,pendingLeaves:leaves,reports};
}
module.exports={getDashboard};
