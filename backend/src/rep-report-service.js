'use strict';
const {prisma,HttpError,requireRole,companyId,asDate}=require('./auth');
const {cycleBounds}=require('./doctor-goal-service');
const {formatDate}=require('./route-helpers');
const {scopedDoctorFilter}=require('./medical-scope');

function canReadSubmittedReport(user,report){
  if(!user||!report||report.companyId!==user.companyId)return false;
  if(user.role==='REP')return report.repId===user.id;
  if(user.role==='COMPANY_ADMIN')return true;
  if(user.role==='TEAM_MANAGER')return Boolean(user.teamId)&&
    report.teamIdAtSubmission===user.teamId;
  return false;
}
// Both report views validate exactly the same scope and date window.
function repReportWindow(user,query){
  requireRole(user,['REP']);
  const from=asDate(query?.from),to=asDate(query?.to);
  if(from>to)throw new HttpError(400,'تاريخ نهاية التقرير قبل تاريخ البداية');
  const spanDays=Math.round((to.getTime()-from.getTime())/86400000)+1;
  if(spanDays>366)throw new HttpError(400,'الفترة المحددة للتقرير أطول من سنة');
  const c=companyId(user),where={companyId:c,repId:user.id,
    visitDate:{gte:from,lte:to}};
  return {from,to,c,where};
}
// Home needs only the target count. Do not fetch doctor assignments, goals,
// cycle coverage, detailed visit rows or working-day settings for this view.
async function countRepReportTargets(user,query){
  const {from,to,where}=repReportWindow(user,query);
  const totalTargets=await prisma.visitTarget.count({
    where:{visit:{...where,type:{in:['DOCTOR','PHARMACY','HOSPITAL']}}}
  });
  return {from:formatDate(from),to:formatDate(to),totalTargets};
}
// Full reports retain their existing calculation and public contract.
async function calculateRepReport(user,query,includeRows=false){
  const {from,to,c,where}=repReportWindow(user,query);
  const types=['DOCTOR','PHARMACY','HOSPITAL'];
  const [doctorWhere,tours, ...rest]=await Promise.all([
    scopedDoctorFilter(user),
    prisma.visit.count({where}),
    ...types.map(type=>prisma.visitTarget.count({where:{visit:{...where,type}}})),
    prisma.companySettings.findUnique({where:{companyId:c}}),
    includeRows?prisma.visit.findMany({
      where,orderBy:[{visitDate:'asc'},{createdAt:'asc'},{id:'asc'}],
      take:5001,select:{id:true,type:true,visitDate:true,note:true,
        targets:{select:{doctor:{select:{name:true}},pharmacy:{select:{name:true}},
          hospital:{select:{name:true}},areaAtVisit:{select:{name:true}}}}}
    }):Promise.resolve(null)
  ]);
  const counts=rest.slice(0,3),settings=rest[3],visits=rest[4];
  if(visits&&visits.length>5000)
    throw new HttpError(413,'عدد الجولات في التقرير كبير، اختر فترة أقصر');
  const activeWeekdays=new Set(Array.isArray(settings?.workingDays)?
    settings.workingDays:[0,1,2,3,4,6]);
  let workingDays=0;
  for(let day=new Date(from);day<=to;day.setUTCDate(day.getUTCDate()+1)){
    if(activeWeekdays.has(day.getUTCDay()))workingDays++;
  }
  const totalTargets=counts.reduce((sum,count)=>sum+count,0);
  // The original report preview shows current-cycle coverage, independent of
  // the selected reporting date window. Use the same per-rep, weighted target
  // calculation as the representative workspace, not the team's quota.
  const {start:cycleStart,end:cycleEnd}=cycleBounds(settings);
  const doctors=await prisma.doctor.findMany({where:{...doctorWhere,active:true},
    select:{id:true,grade:true}});
  const ids=doctors.map(doctor=>doctor.id);
  const [personalGoals,doctorCounts]=ids.length?await Promise.all([
    prisma.doctorVisitGoal.findMany({where:{companyId:c,scope:'REP',ownerId:user.id,
      cycleStart,cycleEnd,doctorId:{in:ids}},select:{doctorId:true,target:true}}),
    prisma.visitTarget.groupBy({by:['doctorId'],where:{doctorId:{in:ids},
      visit:{companyId:c,repId:user.id,type:'DOCTOR',
        visitDate:{gte:cycleStart,lte:cycleEnd}}},_count:{_all:true}})
  ]):[[],[]];
  const goalsById=new Map(personalGoals.map(goal=>[goal.doctorId,goal.target]));
  const countsById=new Map(doctorCounts.map(row=>[row.doctorId,row._count._all]));
  const goalFor=doctor=>goalsById.get(doctor.id)??
    (doctor.grade==='A'?(settings?.frequencyA??4):
      doctor.grade==='B'?(settings?.frequencyB??2):(settings?.frequencyC??1));
  const expected=doctors.reduce((n,doctor)=>n+goalFor(doctor),0);
  const achieved=doctors.reduce((n,doctor)=>
    n+Math.min(goalFor(doctor),countsById.get(doctor.id)||0),0);
  const cycleCoverage=expected?Math.round(achieved/expected*100):0;
  const result={from:formatDate(from),to:formatDate(to),tours,cycleCoverage,
    byType:Object.fromEntries(types.map((type,i)=>[type,counts[i]])),
    totalTargets,workingDays,
    averagePerWorkingDay:workingDays?Math.round(totalTargets/workingDays*10)/10:null};
  if(!includeRows)return result;
  return {...result,rows:visits.map(visit=>({
    id:visit.id,date:formatDate(visit.visitDate),type:visit.type,
    note:visit.note||null,
    targets:visit.targets.map(target=>({
      name:target.doctor?.name||target.pharmacy?.name||target.hospital?.name||'—',
      area:target.areaAtVisit?.name||'منطقة غير مسجلة'
    }))
  }))};
}

module.exports={canReadSubmittedReport,calculateRepReport,countRepReportTargets};
