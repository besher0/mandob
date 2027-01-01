'use strict';
const {prisma,HttpError,companyId,asDate}=require('./auth');
const {validId}=require('./route-helpers');
const {cycleBounds}=require('./doctor-goal-service');
const {Prisma}=require('@prisma/client');

// Only company administrators may narrow a request by an explicit team.
// Manager and representative scopes always come from their session.
async function companyAnalyticsTeam(user,value){
  if(value===undefined)return null;
  if(user.role!=='COMPANY_ADMIN')throw new HttpError(403,'اختيار الفريق متاح لمدير الشركة فقط');
  const id=validId(value);
  const team=await prisma.team.findFirst({where:{id,companyId:companyId(user)},select:{id:true}});
  if(!team)throw new HttpError(404,'الفريق غير موجود');
  return team.id;
}

// The team-doctor frequency target belongs to the TEAM, not the representative.
// A tour retains the team of its creator at submission time (Visit.teamIdAtVisit).
function frequencyGroups(reps) {
  const groups=new Map();
  for(const rep of reps){
    const key=rep.teamId?'team:'+rep.teamId:'rep:'+rep.id;
    if(!groups.has(key))groups.set(key,{
      key,teamId:rep.teamId||null,teamName:rep.team?.name||'بدون فريق',
      repIds:[],areaIds:new Set(),representatives:[],historicalDoctorIds:new Set()
    });
    const group=groups.get(key);
    group.repIds.push(rep.id);
    group.representatives.push({id:rep.id,name:rep.name});
  }
  return groups;
}

function visitGroupKey(visit,legacyRepToGroup=new Map()){
  if(Object.prototype.hasOwnProperty.call(visit,'teamIdAtVisit')) {
    return visit.teamIdAtVisit?'team:'+visit.teamIdAtVisit:'rep:'+visit.repId;
  }
  // Used only for in-memory tests of objects without the new snapshot property.
  return legacyRepToGroup.get(visit.repId);
}
function aggregateVisitsByTeam(visitTargets,legacyRepToGroup=new Map()) {
  const counts=new Map();
  for(const t of visitTargets){
    const groupKey=visitGroupKey(t.visit,legacyRepToGroup);
    if(!groupKey || !t.doctorId)continue;
    const key=groupKey+':'+t.doctorId;
    counts.set(key,(counts.get(key)||0)+1);
  }
  return counts;
}

// Legacy analysis periods are calendar week (Saturday-Friday) and month,
 // intersected with the active cycle. Targets remain the cycle goals.
function periodWindow(cycleStart,cycleEnd,period='cycle',onDate){
  if(!['cycle','week','month'].includes(period))
    throw new HttpError(400,'فترة التحليل غير صحيحة');
  const anchor=onDate?asDate(onDate):new Date();
  let start=new Date(cycleStart),end=new Date(cycleEnd);
  if(period==='week'){
    const day=(anchor.getUTCDay()+1)%7;
    const weekStart=new Date(anchor);
    weekStart.setUTCDate(anchor.getUTCDate()-day);
    const weekEnd=new Date(weekStart);
    weekEnd.setUTCDate(weekStart.getUTCDate()+6);
    if(weekStart>start)start=weekStart;
    if(weekEnd<end)end=weekEnd;
  }else if(period==='month'){
    const monthStart=new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth(),1));
    const monthEnd=new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+1,0));
    if(monthStart>start)start=monthStart;
    if(monthEnd<end)end=monthEnd;
  }
  return {start,end};
}

// Keep a bounded-memory row reader as a reference and for unusually large
// grouped result sets. Both readers use exactly the same scope predicates.
function frequencyVisitFilters({teamIds,soloIds,individualRepIds}){
  return [
    ...(teamIds.length?[{teamIdAtVisit:{in:teamIds}}]:[]),
    ...(soloIds.length?[{teamIdAtVisit:null,repId:{in:soloIds}}]:[]),
    ...(individualRepIds.length?[{repId:{in:individualRepIds}}]:[])
  ];
}
async function* readFrequencyVisitRows(db,scope){
  const filters=frequencyVisitFilters(scope);
  if(!filters.length||!scope.doctorIds.length)return;
  let cursor;
  for(;;){
    const page=await db.visitTarget.findMany({
      where:{doctorId:{in:scope.doctorIds},visit:{companyId:scope.companyId,type:'DOCTOR',
        visitDate:{gte:scope.from,lte:scope.to},OR:filters}},
      select:{id:true,doctorId:true,visit:{select:{repId:true,teamIdAtVisit:true,visitDate:true}}},
      orderBy:{id:'asc'},take:500,...(cursor?{cursor:{id:cursor},skip:1}:{})
    });
    yield* page;
    if(page.length<500)return;
    cursor=page.at(-1).id;
  }
}
async function* readFrequencyVisitCounts(db,scope){
  const {companyId:company,doctorIds,teamIds,soloIds,individualRepIds,from,to}=scope;
  if(!doctorIds.length||(!teamIds.length&&!soloIds.length&&!individualRepIds.length))return;
  const visibility=[
    ...(teamIds.length?[Prisma.sql`v."teamIdAtVisit" IN (${Prisma.join(teamIds)})`]:[]),
    ...(soloIds.length?[Prisma.sql`(v."teamIdAtVisit" IS NULL AND v."repId" IN (${Prisma.join(soloIds)}))`]:[]),
    ...(individualRepIds.length?[Prisma.sql`v."repId" IN (${Prisma.join(individualRepIds)})`]:[])
  ];
  // Group by BOTH historical team and actual representative, so personal
  // goals continue to include visits before a representative transferred.
  const rows=await db.$queryRaw(Prisma.sql`
    SELECT t."doctorId",v."teamIdAtVisit",v."repId",MAX(v."visitDate") AS "lastVisit",COUNT(*)::bigint AS "count"
    FROM "VisitTarget" t
    JOIN "Visit" v ON v.id=t."visitId"
    WHERE v."companyId"=${company} AND v."type"='DOCTOR'
      AND v."visitDate">=${from} AND v."visitDate"<=${to}
      AND t."doctorId" IN (${Prisma.join(doctorIds)})
      AND (${Prisma.join(visibility,' OR ')})
    GROUP BY t."doctorId",v."teamIdAtVisit",v."repId"
    ORDER BY MIN(t.id)
    LIMIT 100001
  `);
  if(rows.length>100000){
    // No new report-size restriction or partial result.
    yield* readFrequencyVisitRows(db,scope);
    return;
  }
  for(const row of rows){
    yield {doctorId:row.doctorId,visit:{repId:row.repId,teamIdAtVisit:row.teamIdAtVisit,visitDate:row.lastVisit},
      count:Number(row.count)};
  }
}

async function getFrequency(user,options={},readCounts=readFrequencyVisitCounts) {
  const c=companyId(user);
  if(!['REP','TEAM_MANAGER','COMPANY_ADMIN'].includes(user.role))
    throw new HttpError(403,'ليس لديك صلاحية عرض التقرير');
  const companyTeamId=await companyAnalyticsTeam(user,options.teamId);
  // Private multi-team read mode for the manager's assigned-teams overview.
  // Public /analytics/frequency still uses the active team only. Never trust
  // an unverified teamId: this path accepts a subset of session-authorized IDs.
  const requestedTeams=options.teamIds;
  let visibleTeamIds=null;
  if(requestedTeams!==undefined){
    if(user.role!=='TEAM_MANAGER'||!Array.isArray(requestedTeams)||
       requestedTeams.length>300||
       requestedTeams.some(id=>typeof id!=='string'||
         !(user.managedTeamIds||[]).includes(id)))
      throw new HttpError(403,'الفرق المطلوبة ليست ضمن صلاحية مدير الفريق');
    visibleTeamIds=[...new Set(requestedTeams)];
  }
  if(user.role==='TEAM_MANAGER'&&!user.teamId&&!visibleTeamIds?.length)return {
    items:[],completed:0,total:0,personalItems:[],personalCompleted:0,personalTotal:0
  };
  const settings=await prisma.companySettings.findUnique({where:{companyId:c}});
  const {start,end}=cycleBounds(settings);
  const {start:queryStart,end:queryEnd}=options.range||
    periodWindow(start,end,options.period||'cycle',options.onDate);

  const periodInfo={
    cycleStart:start.toISOString().slice(0,10),cycleEnd:end.toISOString().slice(0,10),
    periodStart:queryStart.toISOString().slice(0,10),
    periodEnd:queryEnd.toISOString().slice(0,10),period:options.period||'cycle'
  };
  const repWhere={companyId:c,role:'REP'};
  if(user.role==='REP'){
    if(user.teamId)repWhere.teamId=user.teamId;
    else repWhere.id=user.id;
  }
  if(user.role==='TEAM_MANAGER')
    repWhere.teamId=visibleTeamIds?{in:visibleTeamIds}:user.teamId;
  const teamWhere={companyId:c};
  if(companyTeamId){
    repWhere.teamId=companyTeamId;
    teamWhere.id=companyTeamId;
  }
  if(user.role==='TEAM_MANAGER')
    teamWhere.id=visibleTeamIds?{in:visibleTeamIds}:user.teamId;
  if(user.role==='REP')teamWhere.id=user.teamId||'__NO_TEAM__';
  // Independent tenant-scoped directories can be fetched in one latency window.
  const [reps,teams]=await Promise.all([
    prisma.user.findMany({where:repWhere,
      select:{id:true,name:true,teamId:true,team:{select:{name:true}}},take:301}),
    prisma.team.findMany({where:teamWhere,select:{id:true,name:true},take:301})
  ]);
  if(reps.length>300)throw new HttpError(413,'عدد المندوبين كبير جداً؛ استخدم فلترة');
  if(teams.length>300)throw new HttpError(413,'عدد الفرق كبير جداً؛ استخدم فلترة');

  const groups=frequencyGroups(reps);
  for(const team of teams){
    const key='team:'+team.id;
    if(!groups.has(key))groups.set(key,{
      key,teamId:team.id,teamName:team.name,repIds:[],areaIds:new Set(),
      representatives:[],historicalDoctorIds:new Set()
    });
  }
  const repToCurrentGroup=new Map();
  for(const group of groups.values())for(const id of group.repIds)repToCurrentGroup.set(id,group.key);
  const ids=reps.map(r=>r.id);
  const repById=new Map(reps.map(r=>[r.id,r]));
  const teamIds=teams.map(t=>t.id);
  // REP sees the shared team target, but personal goals remain private to that rep.
  const personalVisibleIds=user.role==='REP'?[user.id]:ids;
  // These reads only depend on the authorized team/rep IDs and cycle, not on
  // one another. Preserve existing authorization and aggregation rules.
  const [areas,goals,doctors,specialties]=await Promise.all([
    ids.length?prisma.repArea.findMany({
      where:{repId:{in:ids}},select:{repId:true,areaId:true}}):Promise.resolve([]),
    prisma.doctorVisitGoal.findMany({
      where:{companyId:c,cycleStart:start,cycleEnd:end,
        OR:[{scope:'TEAM',ownerId:{in:teamIds}},
            {scope:'REP',ownerId:{in:personalVisibleIds}}]},
      select:{scope:true,ownerId:true,doctorId:true,target:true},
      take:5001
    }),
    prisma.doctor.findMany({where:{companyId:c},
      select:{id:true,name:true,active:true,grade:true,specialty:true,areaId:true,
        area:{select:{name:true}},
        doctorAreas:{select:{areaId:true,area:{select:{name:true}}}}},take:5001}),
    teamIds.length?prisma.teamSpecialty.findMany({
      where:{teamId:{in:teamIds}},select:{teamId:true,specialty:true}}):Promise.resolve([])
  ]);
  for(const row of areas)groups.get(repToCurrentGroup.get(row.repId))?.areaIds.add(row.areaId);
  if(goals.length>5000)throw new HttpError(413,'عدد الأهداف كبير جداً');
  const teamGoals=new Map(goals.filter(g=>g.scope==='TEAM')
    .map(g=>[g.ownerId+':'+g.doctorId,g]));
  const individualGoals=goals.filter(g=>g.scope==='REP');
  const individualRepIds=[...new Set(individualGoals.map(g=>g.ownerId))];
  // Solo tours have NULL teamIdAtVisit; expose only the owner's solo history.
  const soloIds=user.role==='COMPANY_ADMIN'&&!companyTeamId?ids:
    user.role==='REP'&&!user.teamId?[user.id]:[];
  const visitScope={companyId:c,teamIds,soloIds,individualRepIds,from:queryStart,to:queryEnd};
  if(!frequencyVisitFilters(visitScope).length||!doctors.length)return {
    ...periodInfo,items:[],completed:0,total:0,personalItems:[],personalCompleted:0,personalTotal:0
  };

  // Keep the existing directory and goal limits and historical visibility.
  if(doctors.length>5000)throw new HttpError(413,'عدد الأطباء كبير جداً؛ أضف فلترة');
  const counts=new Map(),personalCounts=new Map(),lastVisits=new Map();
  for await(const row of readCounts(prisma,{...visitScope,doctorIds:doctors.map(d=>d.id)})){
    const quantity=row.count??1;
    const key=visitGroupKey(row.visit);
    if(companyTeamId&&row.visit.teamIdAtVisit!==companyTeamId)continue;
    const teamDoctor=key+':'+row.doctorId;
    const date=row.visit.visitDate;
    if(date&&(!lastVisits.has(teamDoctor)||date>lastVisits.get(teamDoctor)))lastVisits.set(teamDoctor,date);
    counts.set(teamDoctor,(counts.get(teamDoctor)||0)+quantity);
    const personalDoctor=row.visit.repId+':'+row.doctorId;
    personalCounts.set(personalDoctor,(personalCounts.get(personalDoctor)||0)+quantity);
    if(!groups.has(key)&&user.role==='COMPANY_ADMIN'&&key.startsWith('rep:')){
      const rep=repById.get(key.slice(4));
      if(rep)groups.set(key,{key,teamId:null,teamName:'بدون فريق',
        repIds:[rep.id],areaIds:new Set(),representatives:[{id:rep.id,name:rep.name}],
        historicalDoctorIds:new Set()});
    }
    groups.get(key)?.historicalDoctorIds.add(row.doctorId);
  }
  const specialtyMap=new Map();
  for(const row of specialties){
    if(!specialtyMap.has(row.teamId))specialtyMap.set(row.teamId,new Set());
    specialtyMap.get(row.teamId).add(row.specialty.trim());
  }

  const items=[];
  for(const group of groups.values()){
    const allowed=group.teamId?specialtyMap.get(group.teamId):null;
    for(const d of doctors){
      const seen=group.historicalDoctorIds.has(d.id);
      const assigned=group.teamId?teamGoals.get(group.teamId+':'+d.id):null;
      if(!d.active && !seen)continue; // archived doctor with no visits in this cycle is not a new target
      if(!seen && !assigned && !group.areaIds.has(d.areaId) &&
         !d.doctorAreas.some(link=>group.areaIds.has(link.areaId)))continue;
      if(!seen && !assigned && allowed?.size && !allowed.has(d.specialty.trim()))continue;
      const target=assigned?.target??(d.grade==='A'?(settings?.frequencyA??4):
        d.grade==='B'?(settings?.frequencyB??2):(settings?.frequencyC??1));
      const done=counts.get(group.key+':'+d.id)||0;
      items.push({id:d.id,teamId:group.teamId,teamName:group.teamName,
        representatives:group.representatives,name:d.name,specialty:d.specialty,
        area:[...new Set([d.area.name,...d.doctorAreas.map(link=>link.area.name)])].join('، '),
        lastVisit:lastVisits.get(group.key+':'+d.id)?.toISOString().slice(0,10)||null,
        grade:d.grade,done,target,goalSource:assigned?'EXPLICIT':'GRADE',
        coverage:Math.min(100,Math.round(done/target*100))});
      if(items.length>25000)throw new HttpError(413,'عدد عناصر التقرير كبير جداً');
    }
  }
  const doctorById=new Map(doctors.map(d=>[d.id,d]));
  const personalItems=[];
  for(const goal of individualGoals){
    const doctor=doctorById.get(goal.doctorId),rep=repById.get(goal.ownerId);
    if(!doctor||!rep)continue;
    const done=personalCounts.get(rep.id+':'+doctor.id)||0;
    personalItems.push({
      id:doctor.id,repId:rep.id,repName:rep.name,teamId:rep.teamId,
      name:doctor.name,specialty:doctor.specialty,area:[...new Set([doctor.area.name,
        ...doctor.doctorAreas.map(link=>link.area.name)])].join('، '),
      grade:doctor.grade,done,target:goal.target,
      coverage:Math.min(100,Math.round(done/goal.target*100)),
      goalSource:'EXPLICIT'
    });
  }
  personalItems.sort((a,b)=>a.repName.localeCompare(b.repName)||a.name.localeCompare(b.name));
  return {items,completed:items.filter(r=>r.done>=r.target).length,total:items.length,
    personalItems,personalCompleted:personalItems.filter(r=>r.done>=r.target).length,
    personalTotal:personalItems.length,
    ...periodInfo};
}
module.exports={companyAnalyticsTeam,getFrequency,periodWindow,frequencyGroups,aggregateVisitsByTeam,visitGroupKey,
  readFrequencyVisitRows,readFrequencyVisitCounts};
