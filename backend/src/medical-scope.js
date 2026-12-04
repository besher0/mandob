'use strict';
const {prisma,companyId}=require('./auth');
const {doctorTargetWhere}=require('./doctor-access');

function teamRepCriteria(user){
  return {companyId:companyId(user),role:'REP',teamId:user.teamId||'__UNASSIGNED__'};
}
function repFilter(user) {
  const c=companyId(user);
  if(user.role==='REP')return {companyId:c,id:user.id};
  if(user.role==='TEAM_MANAGER')return teamRepCriteria(user);
  return {companyId:c,role:'REP'};
}
function entityFilter(user) {
  const companyIdValue=companyId(user);
  if(user.role==='REP')return {companyId:companyIdValue,area:{repAreas:{some:{repId:user.id}}}};
  if(user.role==='TEAM_MANAGER')return {companyId:companyIdValue,area:{repAreas:{some:{rep:teamRepCriteria(user)}}}};
  return {companyId:companyIdValue};
}
// Reuse the same doctor-area visibility for lists and dashboard counts.
function doctorFilter(user){
  const c=companyId(user),where={companyId:c};
  const repScope=user.role==='REP'?{repId:user.id}:
    user.role==='TEAM_MANAGER'?{rep:teamRepCriteria(user)}:null;
  if(repScope)where.OR=[
    {area:{repAreas:{some:repScope}}},
    {doctorAreas:{some:{area:{repAreas:{some:repScope}}}}}
  ];
  return where;
}
// A REP must see the same eligible doctors in the directory, dashboards and
// reports as the visit transaction permits. Area-only filtering is insufficient:
// the TEAM/CUSTOM specialty policy is enforced by doctorTargetWhere.
async function scopedDoctorFilter(user){
  if(user.role!=='REP')return doctorFilter(user);
  const c=companyId(user);
  const rep=await prisma.user.findFirst({
    where:{id:user.id,companyId:c,role:'REP',active:true},
    include:{repSpecialties:true,team:{include:{specialties:true}}}
  });
  return doctorTargetWhere(rep,c)||{companyId:c,id:{in:[]}};
}
function managerCanSeeRep(user,rep) {
  if(rep.companyId!==user.companyId||rep.role!=='REP')return false;
  if(user.role==='REP')return rep.id===user.id;
  if(user.role==='TEAM_MANAGER')return Boolean(user.teamId)&&rep.teamId===user.teamId;
  return user.role==='COMPANY_ADMIN';
}
module.exports={teamRepCriteria,repFilter,entityFilter,doctorFilter,scopedDoctorFilter,managerCanSeeRep};
