'use strict';
const {prisma,HttpError,requireRole,companyId,scope,asDate,safeInt}=require('../auth');
const {listVisit,include:visitInclude}=require('../visit-service');
const {managerActivityWindow}=require('../manager-activity-window');
const {periodWindow,companyAnalyticsTeam,getFrequency}=require('../analytics-service');
const {validId,formatDate}=require('../route-helpers');
const {cycleBounds}=require('../doctor-goal-service');
const {workingDaysWithin}=require('../domain');
const {teamRepCriteria,entityFilter,doctorFilter}=require('../medical-scope');
const {doctorTargetWhere}=require('../doctor-access');
const {Prisma}=require('@prisma/client');
const {MANAGEMENT,grade}=require('../route-policy');

function registerManagerAnalyticsRoutes(route){
  route('get','/api/company/teams/:id/cycle-details',async(req,res)=>{
    requireRole(req.user,['COMPANY_ADMIN']);
    const c=companyId(req.user),id=validId(req.params.id);
    await companyAnalyticsTeam(req.user,id);
    const settings=await prisma.companySettings.findUnique({where:{companyId:c}});
    const cycle=cycleBounds(settings);
    const from=req.query.from===undefined?cycle.start:asDate(req.query.from);
    const to=req.query.to===undefined?cycle.end:asDate(req.query.to);
    if(from>to||from<cycle.start||to>cycle.end)
      throw new HttpError(400,'اختر فترة صحيحة ضمن السايكل الحالي');
    const visitWhere={companyId:c,teamIdAtVisit:id,visitDate:{gte:from,lte:to}};
    const cycleVisits={companyId:c,teamIdAtVisit:id,visitDate:{gte:cycle.start,lte:cycle.end}};
    const areaScope={companyId:c,repAreas:{some:{rep:{companyId:c,role:'REP',teamId:id}}}};
    const [frequency,pharmacies,hospitals]=await Promise.all([
      getFrequency(req.user,{teamId:id,range:{start:from,end:to}}),
      prisma.pharmacy.findMany({where:{companyId:c,OR:[
        {active:true,area:areaScope},{targets:{some:{visit:cycleVisits}}}]},
        include:{area:{select:{id:true,name:true}}},orderBy:{name:'asc'},take:5001}),
      prisma.hospital.findMany({where:{companyId:c,OR:[
        {active:true,area:areaScope},{targets:{some:{visit:cycleVisits}}}]},
        include:{area:{select:{id:true,name:true}}},orderBy:{name:'asc'},take:5001})
    ]);
    if(pharmacies.length>5000||hospitals.length>5000)
      throw new HttpError(413,'عدد الجهات كبير جداً');
    // Keep the cycle's assigned and historical doctors visible even when the
    // selected interval contains no visits for them.
    if(from.getTime()!==cycle.start.getTime()||to.getTime()!==cycle.end.getTime()){
      const full=await getFrequency(req.user,{teamId:id});
      const selected=new Map(frequency.items.map(row=>[row.id,row]));
      frequency.items=full.items.map(row=>selected.get(row.id)||{
        ...row,done:0,lastVisit:null,coverage:0
      });
    }
    const counts=new Map();
    let cursor;
    for(;;){
      const page=await prisma.visitTarget.findMany({where:{visit:visitWhere,
        OR:[{pharmacyId:{not:null}},{hospitalId:{not:null}}]},
        select:{id:true,pharmacyId:true,hospitalId:true,visit:{select:{visitDate:true}}},
        orderBy:{id:'asc'},take:500,...(cursor?{cursor:{id:cursor},skip:1}:{})});
      for(const row of page){
        const key=row.pharmacyId?'PHARMACY:'+row.pharmacyId:'HOSPITAL:'+row.hospitalId;
        const old=counts.get(key)||{done:0,lastVisit:null};
        const date=formatDate(row.visit.visitDate);
        counts.set(key,{done:old.done+1,lastVisit:date>(old.lastVisit||'')?date:old.lastVisit});
      }
      if(page.length<500)break;
      cursor=page.at(-1).id;
      if(counts.size>10000)throw new HttpError(413,'عدد الجهات كبير جداً');
    }
    const build=(row,type)=>{
      const key=type+':'+row.id,{done=0,lastVisit=null}=counts.get(key)||{};
      const requiredVisits=Math.max(0,row.target);
      return {key,id:row.id,type,name:row.name,repId:'',repName:'الفريق',
        teamId:id,teamName:'',classCode:row.grade||row.category||'—',specialtyId:null,
        specialties:[row.kind||row.specialty||''],areas:[row.area],requiredVisits,
        completedVisits:done,remainingVisits:Math.max(0,requiredVisits-done),
        coverage:requiredVisits?Math.min(100,Math.round(done/requiredVisits*100)):0,
        progressStatus:done===0?'UNVISITED':done>=requiredVisits?'COMPLETE':'INCOMPLETE',lastVisit};
    };
    res.json({cycle:{start:formatDate(cycle.start),end:formatDate(cycle.end)},
      frequency,otherTargets:[...pharmacies.map(p=>build(p,'PHARMACY')),
        ...hospitals.map(h=>build(h,'HOSPITAL'))]});
  });

  // Per-representative area performance follows the recorded area of each
  // visit target. Moving a doctor/rep later never rewrites old attribution.
  route('get','/api/manager/areas/:id/performance',async(req,res)=>{
    requireRole(req.user,['TEAM_MANAGER']);
    const c=companyId(req.user),id=validId(req.params.id);
    const area=await prisma.area.findFirst({where:{id,companyId:c,
      repAreas:{some:{rep:teamRepCriteria(req.user)}}},
      select:{id:true,name:true,group:{select:{name:true}}}});
    if(!area)throw new HttpError(404,'المنطقة غير موجودة بفريقك');
    const [reps,doctors,settings]=await Promise.all([
      prisma.user.findMany({where:{...teamRepCriteria(req.user),
        repAreas:{some:{areaId:id}}},select:{
        id:true,name:true,team:{select:{name:true}}},orderBy:{name:'asc'}}),
      prisma.doctor.findMany({where:{companyId:c,active:true,OR:[
        {areaId:id},{doctorAreas:{some:{areaId:id}}}]},
        select:{id:true,grade:true}}),
      prisma.companySettings.findUnique({where:{companyId:c}})
    ]);
    const {start,end}=cycleBounds(settings);
    const doctorIds=doctors.map(row=>row.id),repIds=reps.map(row=>row.id);
    const [records,goals,teamGoals]=await Promise.all([
      repIds.length&&doctorIds.length?prisma.visitTarget.findMany({
        where:{areaIdAtVisit:id,doctorId:{in:doctorIds},
          visit:{companyId:c,teamIdAtVisit:req.user.teamId,
            repId:{in:repIds},type:'DOCTOR',visitDate:{gte:start,lte:end}}},
        select:{doctorId:true,visit:{select:{repId:true}}},take:5001}):[],
      repIds.length&&doctorIds.length?prisma.doctorVisitGoal.findMany({
        where:{companyId:c,scope:'REP',ownerId:{in:repIds},
          doctorId:{in:doctorIds},cycleStart:start,cycleEnd:end},
        select:{ownerId:true,doctorId:true,target:true}}):[],
      doctorIds.length?prisma.doctorVisitGoal.findMany({
        where:{companyId:c,scope:'TEAM',ownerId:req.user.teamId,
          doctorId:{in:doctorIds},cycleStart:start,cycleEnd:end},
        select:{doctorId:true,target:true}}):[]
    ]);
    if(records.length>5000)throw new HttpError(413,
      'الزيارات كثيرة جداً لعرض التفاصيل مرة واحدة');
    const done=new Map(),goalMap=new Map(goals.map(goal=>[
      goal.ownerId+':'+goal.doctorId,goal.target]));
    const teamGoalMap=new Map(teamGoals.map(goal=>[goal.doctorId,goal.target]));
    for(const row of records){
      const key=row.visit.repId+':'+row.doctorId;
      done.set(key,(done.get(key)||0)+1);
    }
    const defaultGoal=doctor=>doctor.grade==='A'?settings?.frequencyA??4:
      doctor.grade==='B'?settings?.frequencyB??2:settings?.frequencyC??1;
    const details=reps.map(rep=>{
      const goalFor=doctor=>goalMap.get(rep.id+':'+doctor.id)??
        teamGoalMap.get(doctor.id)??defaultGoal(doctor);
      const target=doctors.reduce((n,doctor)=>n+goalFor(doctor),0);
      const covered=doctors.reduce((n,doctor)=>n+
        Math.min(goalFor(doctor),done.get(rep.id+':'+doctor.id)||0),0);
      const completedVisits=doctors.reduce((n,doctor)=>n+
        (done.get(rep.id+':'+doctor.id)||0),0);
      const visitedDoctors=doctors.filter(doctor=>done.get(rep.id+':'+doctor.id)>0).length;
      return {id:rep.id,name:rep.name,teamName:rep.team?.name||'فريقك',
        coverage:target?Math.round(covered/target*100):0,
        visitedDoctors,doctorsCount:doctors.length,
        completedVisits,requiredVisits:target};
    });
    res.json({area,cycle:{start:formatDate(start),end:formatDate(end),
      frequency:{A:settings?.frequencyA??4,B:settings?.frequencyB??2,
        C:settings?.frequencyC??1}},reps:details});
  });

  // Exact medical history across all visits; the old UI's last-200-visit
  // approximation can incorrectly say "never visited" after pagination.
  // Accurate manager analytics for the requested cycle/week/month, without
  // relying on just the first 200 historical tour records.
  route('get','/api/manager/visit-distribution',async(req,res)=>{
    requireRole(req.user,MANAGEMENT);
    const c=companyId(req.user);
    const selectedTeam=await companyAnalyticsTeam(req.user,req.query?.teamId);
    const teamId=req.user.role==='COMPANY_ADMIN'?selectedTeam:req.user.teamId;
    if(req.user.role==='TEAM_MANAGER'&&!teamId)throw new HttpError(403,'لم يتم تحديد فريق');
    const settings=await prisma.companySettings.findUnique({where:{companyId:c}});
    const {start,end}=cycleBounds(settings);
    const period=req.query?.period||'cycle';
    const {start:from,end:to}=periodWindow(start,end,period,req.query?.onDate);
    const where={companyId:c,...(teamId?{teamIdAtVisit:teamId}:{}),visitDate:{gte:from,lte:to}};
    const rosterWhere={companyId:c,role:'REP',...(teamId?{teamId}:{})};
    const teamCondition=teamId?Prisma.sql`AND v."teamIdAtVisit"=${teamId}`:Prisma.empty;
    const [byType,byRep,roster,productPromotions]=await Promise.all([
      prisma.visit.groupBy({by:['type'],where,_count:{_all:true}}),
      prisma.$queryRaw`SELECT v."repId" AS "repId", COUNT(t."id")::integer AS "count"
        FROM "Visit" v INNER JOIN "VisitTarget" t ON t."visitId"=v."id"
        WHERE v."companyId"=${c} ${teamCondition}
          AND v."visitDate">=${from} AND v."visitDate"<=${to}
        GROUP BY v."repId"`,
      prisma.user.findMany({where:rosterWhere,
        select:{id:true,name:true,dailyTarget:true},orderBy:{name:'asc'}}),
      prisma.visitProduct.groupBy({
        by:['productId'],where:{visit:where},
        _count:{_all:true},_sum:{quantity:true}
      })
    ]);
    const promotedProducts=productPromotions.length?
      await prisma.product.findMany({
        where:{companyId:c,id:{in:productPromotions.map(row=>row.productId)}},
        select:{id:true,name:true}
      }):[];
    const productNames=new Map(promotedProducts.map(product=>[product.id,product.name]));
    const byProduct=productPromotions.map(row=>({
      id:row.productId,name:productNames.get(row.productId)||'صنف غير معروف',
      promotions:row._count._all,quantity:row._sum.quantity||0
    })).sort((a,b)=>b.promotions-a.promotions||a.name.localeCompare(b.name,'ar'));
    const repCounts=new Map(byRep.map(item=>[item.repId,item.count]));
    const workdaySet=new Set(Array.isArray(settings?.workingDays)?
      settings.workingDays:[0,1,2,3,4,6]);
    const todayUtc=asDate(new Date().toISOString().slice(0,10));
    let elapsedWorkingDays=0;
    const totalSpan=Math.round((to-from)/86400000);
    if(totalSpan>=0&&totalSpan<=366){
      for(let time=from.getTime();time<=Math.min(to.getTime(),todayUtc.getTime());
        time+=86400000){
        if(workdaySet.has(new Date(time).getUTCDay()))elapsedWorkingDays++;
      }
    }
    res.json({period,from:formatDate(from),to:formatDate(to),
      byType:Object.fromEntries(['DOCTOR','PHARMACY','HOSPITAL'].map(type=>[
        type,byType.find(item=>item.type===type)?._count._all||0])),
      byRep:roster.map(rep=>{
        const done=repCounts.get(rep.id)||0,target=elapsedWorkingDays*rep.dailyTarget;
        return {id:rep.id,name:rep.name,done,target,
          coverage:target?Math.min(100,Math.round(done/target*100)):null};
      }),byProduct,elapsedWorkingDays});
  });
  route('get','/api/manager/medical-stats',async(req,res)=>{
    requireRole(req.user,MANAGEMENT);
    const isCompanyAdmin=req.user.role==='COMPANY_ADMIN';
    const entityId=req.query?.entityId===undefined?null:validId(req.query.entityId);
    // The company directory explicitly opts into bounded pages. The existing
    // unbounded company request stays forbidden and team statistics stay scoped.
    const directory=req.query?.directory==='true';
    if(req.query?.directory!==undefined&&req.query.directory!=='true')
      throw new HttpError(400,'وضع عرض الإحصاءات غير صالح');
    if(directory&&!isCompanyAdmin)throw new HttpError(403,'عرض إحصاءات الشركة لمدير الشركة فقط');
    if(directory&&entityId)throw new HttpError(400,'اختر جهة واحدة أو صفحة الإحصاءات');
    if(isCompanyAdmin&&!entityId&&!directory)
      throw new HttpError(403,'يجب تحديد جهة طبية واحدة لعرض إحصاءاتها');
    if(req.query?.includeArchived!==undefined&&
      (!directory||!['true','false'].includes(req.query.includeArchived)))
      throw new HttpError(400,'قيمة includeArchived غير صحيحة');
    const kind=req.query?.kind;
    const fields={doctors:{model:'doctor',column:'doctorId'},
      pharmacies:{model:'pharmacy',column:'pharmacyId'},
      hospitals:{model:'hospital',column:'hospitalId'}};
    if(!Object.prototype.hasOwnProperty.call(fields,kind))
      throw new HttpError(400,'نوع الجهة غير صالح');
    const c=companyId(req.user),info=fields[kind];
    const where={...(kind==='doctors'?doctorFilter(req.user):entityFilter(req.user)),
      ...((isCompanyAdmin&&!directory)||(directory&&req.query.includeArchived==='true')?{}:{active:true}),
      ...(entityId?{id:entityId}:{})};
    const paging=directory?{
      take:safeInt(req.query.limit??100,'limit',1,500),
      skip:safeInt(req.query.offset??0,'offset',0,100000),
      orderBy:[{name:'asc'},{id:'asc'}]
    }:{take:2001};
    const entities=await prisma[info.model].findMany({where,
      select:{id:true,...(isCompanyAdmin?(kind==='doctors'?{grade:true}:{target:true}):{})},...paging});
    if(entityId&&!entities.length)throw new HttpError(404,'الجهة غير موجودة');
    if(entities.length>2000)throw new HttpError(413,'عدد الجهات كبير جداً');
    if(!entities.length)return res.json([]);
    const ids=entities.map(item=>item.id);
    const column=Prisma.raw('t."'+info.column+'"');
    const settings=await prisma.companySettings.findUnique({where:{companyId:c}});
    const {start,end}=cycleBounds(settings);
    const stats=await prisma.$queryRaw(Prisma.sql`
      SELECT ${column} AS "entityId",
        MAX(v."visitDate") AS "lastDate",
        COUNT(*)::integer AS "total",
        COUNT(*) FILTER (WHERE v."visitDate">=${formatDate(start)}::date
          AND v."visitDate"<=${formatDate(end)}::date)::integer AS "cycleCount"
      FROM "VisitTarget" t
      INNER JOIN "Visit" v ON v."id"=t."visitId"
      WHERE ${column} IN (${Prisma.join(ids)})
        AND v."companyId"=${c} ${isCompanyAdmin?Prisma.empty:Prisma.sql`AND v."teamIdAtVisit"=${req.user.teamId}`}
      GROUP BY ${column}`);
    if(isCompanyAdmin){
      const byId=new Map(stats.map(row=>[row.entityId,row]));
      // Company coverage uses all company visits against the base cycle target,
      // not a selected team's goal. Include unvisited records with zero counts.
      return res.json(entities.map(entity=>{
        const row=byId.get(entity.id);
        const target=kind==='doctors'?(entity.grade==='A'?settings?.frequencyA??4:
          entity.grade==='B'?settings?.frequencyB??2:settings?.frequencyC??1):entity.target;
        const cycleCount=row?.cycleCount??0;
        return {id:entity.id,lastVisit:row?.lastDate?formatDate(row.lastDate):null,
          total:row?.total??0,cycleCount,coverage:target?Math.min(100,Math.round(cycleCount/target*100)):0};
      }));
    }
    res.json(stats.map(row=>({
      id:row.entityId,lastVisit:formatDate(row.lastDate),
      total:row.total,cycleCount:row.cycleCount
    })));
  });

  route('get','/api/manager/team-weekly-activity',async(req,res)=>{
    requireRole(req.user,['TEAM_MANAGER']);
    const c=companyId(req.user);
    if(!req.user.teamId)throw new HttpError(403,'لم يتم ربط المدير بفريق');
    const onDate=asDate(req.query?.onDate||new Date().toISOString().slice(0,10));
    const windowMode=req.query?.window||'week';
    if(!['week','last7'].includes(windowMode))
      throw new HttpError(400,'نافذة الإحصاءات غير صالحة');
    const {start,end}=managerActivityWindow(onDate,windowMode);
    // The new rolling window is opt-in: old weekly cards retain Saturday-Friday.
    const settings=await prisma.companySettings.findUnique({where:{companyId:c}});
    const {start:cycleStart,end:cycleEnd}=cycleBounds(settings);
    const [byDay,byRep,lastActivity,cycleByRep]=await Promise.all([
      // Counts are target visits, not tours. Filter in PostgreSQL before grouping.
      prisma.$queryRaw`SELECT v."visitDate" AS "visitDate", COUNT(t."id")::integer AS "count"
        FROM "Visit" v INNER JOIN "VisitTarget" t ON t."visitId"=v."id"
        WHERE v."companyId"=${c} AND v."teamIdAtVisit"=${req.user.teamId}
          AND v."visitDate">=${start} AND v."visitDate"<=${end}
        GROUP BY v."visitDate"`,
      prisma.$queryRaw`SELECT v."repId" AS "repId", COUNT(t."id")::integer AS "count"
        FROM "Visit" v INNER JOIN "VisitTarget" t ON t."visitId"=v."id"
        WHERE v."companyId"=${c} AND v."teamIdAtVisit"=${req.user.teamId}
          AND v."visitDate">=${start} AND v."visitDate"<=${end}
        GROUP BY v."repId"`,
      prisma.visit.groupBy({by:['repId'],where:{companyId:c,teamIdAtVisit:req.user.teamId},
        _max:{visitDate:true}}),
      // Active-cycle representative target visits, not the seven-day chart.
      // Historical attribution stays with the team that received each visit.
      prisma.$queryRaw`SELECT v."repId" AS "repId",
          COUNT(t."id")::integer AS "count",
          MAX(v."visitDate") AS "lastVisit"
        FROM "Visit" v INNER JOIN "VisitTarget" t ON t."visitId"=v."id"
        WHERE v."companyId"=${c} AND v."teamIdAtVisit"=${req.user.teamId}
          AND v."visitDate">=${cycleStart} AND v."visitDate"<=${cycleEnd}
        GROUP BY v."repId"`
    ]);
    const countsByDate=new Map(byDay.map(row=>[formatDate(row.visitDate),row.count]));
    const days=Array.from({length:7},(_,i)=>{
      const day=new Date(start);
      day.setUTCDate(start.getUTCDate()+i);
      return {date:formatDate(day),weekday:day.getUTCDay(),
        count:countsByDate.get(formatDate(day))||0};
    });
    res.json({start:formatDate(start),end:formatDate(end),days,
      perRep:byRep.map(row=>({repId:row.repId,count:row.count})),
      lastByRep:lastActivity.map(row=>({repId:row.repId,lastVisit:formatDate(row._max.visitDate)})),
      cycleByRep:cycleByRep.map(row=>({
        repId:row.repId,count:row.count,lastVisit:formatDate(row.lastVisit)
      }))});
  });
  // Manager-only complete detail view of one *currently assigned* representative.
  // Target totals are counted in PostgreSQL; only 100 recent tours are shipped.
  // The V2 representative detail uses the *same* allowed doctor directory
  // as visit submission. The rep's current team, permitted specialties and
  // assigned areas determine eligible entities. Visit counts are credited only
  // to this manager's active team at visit time, never another team.
  async function representativeTargets(req,res,companyView=false){
    requireRole(req.user,companyView?['COMPANY_ADMIN']:['TEAM_MANAGER']);
    const c=companyId(req.user),id=validId(req.params.id);
    const rep=await prisma.user.findFirst({
      where:{id,...(companyView?{companyId:c,role:'REP'}:teamRepCriteria(req.user))},
      include:{repAreas:{select:{areaId:true,area:{select:{id:true,name:true}}}},
        repSpecialties:true,team:{include:{specialties:true}}}
    });
    if(!rep)throw new HttpError(404,'المندوب غير موجود ضمن فريقك');
    const settings=await prisma.companySettings.findUnique({where:{companyId:c}});
    const {start,end}=cycleBounds(settings);
    const areaIds=[...new Set(rep.repAreas.map(link=>link.areaId))];
    const whereDoctors=doctorTargetWhere(rep,c);
    const [doctors,pharmacies,hospitals]=await Promise.all([
      whereDoctors?prisma.doctor.findMany({
        where:whereDoctors,
        include:{area:{select:{id:true,name:true}},
          doctorAreas:{include:{area:{select:{id:true,name:true}}}}},
        orderBy:[{name:'asc'},{id:'asc'}],take:1001
      }):Promise.resolve([]),
      areaIds.length?prisma.pharmacy.findMany({
        where:{companyId:c,active:true,areaId:{in:areaIds}},
        include:{area:{select:{id:true,name:true}}},
        orderBy:[{name:'asc'},{id:'asc'}],take:1001
      }):Promise.resolve([]),
      areaIds.length?prisma.hospital.findMany({
        where:{companyId:c,active:true,areaId:{in:areaIds}},
        include:{area:{select:{id:true,name:true}}},
        orderBy:[{name:'asc'},{id:'asc'}],take:1001
      }):Promise.resolve([])
    ]);
    if([doctors,pharmacies,hospitals].some(rows=>rows.length>1000))
      throw new HttpError(413,'عدد الجهات كبير جداً؛ يلزم تقسيم القائمة');
    const doctorIds=doctors.map(d=>d.id);
    const goals=doctorIds.length?await prisma.doctorVisitGoal.findMany({
      where:{companyId:c,cycleStart:start,cycleEnd:end,doctorId:{in:doctorIds},
        OR:[{scope:'REP',ownerId:id},...(rep.teamId?[{scope:'TEAM',ownerId:rep.teamId}]:[])]},
      select:{scope:true,ownerId:true,doctorId:true,target:true}
    }):[];
    const byGoal=new Map(goals.map(goal=>[
      goal.scope+':'+goal.ownerId+':'+goal.doctorId,goal.target
    ]));
    const completed=new Map(),lastVisited=new Map();
    let cursor,loaded=0;
    for(;;){
      const page=await prisma.visitTarget.findMany({
        where:{visit:{companyId:c,repId:id,...(companyView?{}:{teamIdAtVisit:req.user.teamId}),
          visitDate:{gte:start,lte:end}}},
        select:{id:true,doctorId:true,pharmacyId:true,hospitalId:true,
          visit:{select:{visitDate:true}}},
        orderBy:{id:'asc'},take:500,...(cursor?{cursor:{id:cursor},skip:1}:{})
      });
      loaded+=page.length;
      if(loaded>100000)throw new HttpError(413,'عدد الزيارات كبير جداً؛ يلزم تقسيم التقرير');
      for(const row of page){
        const type=row.doctorId?'DOCTOR':row.pharmacyId?'PHARMACY':
          row.hospitalId?'HOSPITAL':null;
        const targetId=row.doctorId||row.pharmacyId||row.hospitalId;
        if(!type||!targetId)continue;
        const key=type+':'+targetId;
        completed.set(key,(completed.get(key)||0)+1);
        const date=formatDate(row.visit.visitDate);
        if(date>(lastVisited.get(key)||''))lastVisited.set(key,date);
      }
      if(page.length<500)break;
      cursor=page[page.length-1].id;
    }
    const build=(row,type,required,areas,classCode,specialties)=>{
      const key=type+':'+row.id;
      const done=completed.get(key)||0;
      const goal=Math.max(0,Number(required)||0);
      const progress=done===0?'UNVISITED':done>=goal?'COMPLETE':'INCOMPLETE';
      const named=[...new Map(areas.filter(Boolean).map(a=>[a.id,a])).values()];
      return {key,id:row.id,type,name:row.name,repId:id,repName:rep.name,
        teamId:rep.teamId,teamName:rep.team?.name||'—',
        classCode:String(classCode||'—'),specialtyId:specialties[0]||null,
        specialties,areas:named,
        requiredVisits:goal,completedVisits:done,
        remainingVisits:Math.max(0,goal-done),lastVisit:lastVisited.get(key)||null,
        coverage:goal?Math.min(100,Math.round(done/goal*100)):0,
        progressStatus:progress};
    };
    const doctorTargets=doctors.map(d=>{
      const target=byGoal.get('REP:'+id+':'+d.id)??
        (rep.teamId?byGoal.get('TEAM:'+rep.teamId+':'+d.id):undefined)??
        (d.grade==='A'?settings?.frequencyA??4:
          d.grade==='B'?settings?.frequencyB??2:settings?.frequencyC??1);
      return build(d,'DOCTOR',target,
        [d.area,...d.doctorAreas.map(link=>link.area)],d.grade,[d.specialty]);
    });
    const otherTargets=[
      ...pharmacies.map(p=>build(p,'PHARMACY',p.target,[p.area],p.grade,
        [p.kind||'صيدلية'])),
      ...hospitals.map(h=>build(h,'HOSPITAL',h.target,[h.area],h.category,
        [h.specialty||'مشفى']))
    ];
    const targets=[...doctorTargets,...otherTargets];
    const required=targets.reduce((sum,t)=>sum+t.requiredVisits,0);
    const done=targets.reduce((sum,t)=>sum+
      Math.min(t.completedVisits,t.requiredVisits),0);
    const doctorProgress={
      uniqueDoctors:new Set(doctorTargets.map(t=>t.id)).size,
      assignments:doctorTargets.length,
      unvisited:doctorTargets.filter(t=>t.progressStatus==='UNVISITED').length,
      incomplete:doctorTargets.filter(t=>t.progressStatus==='INCOMPLETE').length,
      complete:doctorTargets.filter(t=>t.progressStatus==='COMPLETE').length
    };
    res.json({cycle:{start:formatDate(start),end:formatDate(end)},
      teamName:rep.team?.name||'—',doctorProgress,doctorTargets,otherTargets,
      totals:{completedVisits:loaded,requiredVisits:required,
        coverage:required?Math.round(done/required*100):0}});
  }
  async function representativeDetail(req,res,companyView=false){
    requireRole(req.user,companyView?['COMPANY_ADMIN']:['TEAM_MANAGER']);
    const c=companyId(req.user),id=validId(req.params.id);
    const rep=await prisma.user.findFirst({where:{id,...(companyView?{companyId:c,role:'REP'}:teamRepCriteria(req.user))},
      select:{id:true,name:true,username:true,active:true,teamId:true,dailyTarget:true,
        annualLeaveBalance:true,repAreas:{include:{area:{select:{id:true,name:true,city:true}}}},
        repSpecialties:true}});
    if(!rep)throw new HttpError(404,'المندوب غير موجود ضمن فريقك');
    const period=req.query?.period||'cycle';
    if(!['cycle','week','month','all'].includes(period))
      throw new HttpError(400,'فترة الزيارات غير صحيحة');
    const settings=await prisma.companySettings.findUnique({where:{companyId:c}});
    const cycle=cycleBounds(settings);
    const year=new Date().getUTCFullYear();
    const leaveYearStart=new Date(Date.UTC(year,0,1));
    const leaveYearEnd=new Date(Date.UTC(year,11,31));
    const bounds=period==='all'?null:periodWindow(
      cycle.start,cycle.end,period,req.query?.onDate);
    // Only tours attributed to this team at visit time belong in the manager
    // drilldown, even if the representative previously worked for another team.
    const where={companyId:c,repId:id,...(companyView?{}:{teamIdAtVisit:req.user.teamId}),
      ...(bounds?{visitDate:{gte:bounds.start,lte:bounds.end}}:{})};
    const [tours,types,targets,latest,lastRows,approvedAnnualLeaves]=await Promise.all([
      prisma.visit.count({where}),
      prisma.visit.groupBy({by:['type'],where,_count:{_all:true}}),
      Promise.all(['DOCTOR','PHARMACY','HOSPITAL'].map(type=>
        prisma.visitTarget.count({where:{visit:{...where,type}}}))),
      prisma.visit.findFirst({where:{companyId:c,repId:id,
        ...(companyView?{}:{teamIdAtVisit:req.user.teamId})},orderBy:[
        {visitDate:'desc'},{createdAt:'desc'}],select:{visitDate:true}}),
      prisma.visit.findMany({
        where,
        take:100,
        orderBy:[{visitDate:'desc'},{createdAt:'desc'}],
        include:visitInclude
      }),
      prisma.leaveRequest.findMany({
        where:{companyId:c,repId:id,type:'سنوية',status:'APPROVED',
          fromDate:{lte:leaveYearEnd},toDate:{gte:leaveYearStart}},
        select:{fromDate:true,toDate:true}
      })
    ]);
    const workingDays=settings?.workingDays||[0,1,2,3,4,6];
    const approvedDays=approvedAnnualLeaves.reduce((sum,leave)=>sum+
      (workingDaysWithin(formatDate(leave.fromDate),
        formatDate(leave.toDate),workingDays).get(year)||0),0);
    // Legacy Mandob has no carryover/adjustment ledger yet. Zero here means
    // neither category can be recorded, not that a ledger was audited.
    const leaveBalance={year,allocatedDays:rep.annualLeaveBalance,
      remainingDays:Math.max(0,rep.annualLeaveBalance-approvedDays),
      carriedDays:0,adjustmentDays:0,accountingMode:'LEGACY_NO_LEDGER'};
    const tourCounts=Object.fromEntries(types.map(row=>[row.type,row._count._all]));
    const targetCounts=Object.fromEntries(['DOCTOR','PHARMACY','HOSPITAL']
      .map((type,i)=>[type,targets[i]]));
    res.json({rep,leaveBalance,period,periodStart:bounds?formatDate(bounds.start):null,
      periodEnd:bounds?formatDate(bounds.end):null,tours,
      tourCounts,targetCounts,lastVisit:latest?formatDate(latest.visitDate):null,
      visits:lastRows.map(visit=>{
        const item=listVisit(visit);
        return {...item,date:item.visitDate,targets:item.targets.map(target=>({
          ...target,name:target.name||'—',area:target.areaNameAtVisit||'—'
        }))};
      })});
  }
  route('get','/api/manager/reps/:id/v2-targets',(req,res)=>representativeTargets(req,res));
  route('get','/api/company/reps/:id/v2-targets',(req,res)=>representativeTargets(req,res,true));
  route('get','/api/manager/reps/:id/detail',(req,res)=>representativeDetail(req,res));
  route('get','/api/company/reps/:id/detail',(req,res)=>representativeDetail(req,res,true));
}
module.exports={registerManagerAnalyticsRoutes};
