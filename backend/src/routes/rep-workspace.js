'use strict';
const {prisma,HttpError,requireRole,companyId,scope}=require('../auth');
const {periodWindow}=require('../analytics-service');
const {formatDate}=require('../route-helpers');
const {cycleBounds}=require('../doctor-goal-service');
const {entityFilter,scopedDoctorFilter}=require('../medical-scope');
const {Prisma}=require('@prisma/client');
const {grade}=require('../route-policy');

function registerRepWorkspaceRoutes(route){
  // Representative home counts are based on assigned, active medical entities.
  // Unvisited is specific to this rep's visits in the configured cycle, never
  // inferred from obsolete legacy status fields or another representative's visits.
  route('get','/api/rep-workspace-summary',async(req,res)=>{
    requireRole(req.user,['REP']);
    const c=companyId(req.user);
    const view=req.query?.view;
    if(view!==undefined&&view!=='home')throw new HttpError(400,'عرض مساحة العمل غير صحيح');
    const home=view==='home';
    // Directory reads are independent of cycle dates. Only doctors depend on
    // the current specialty policy; do not make other reads wait for it.
    const [settings,doctors,pharmacies,hospitals]=await Promise.all([
      prisma.companySettings.findUnique({where:{companyId:c}}),
      scopedDoctorFilter(req.user).then(doctorWhere=>prisma.doctor.findMany({
        where:{...doctorWhere,active:true},select:{id:true,grade:true,
          area:{select:{id:true,name:true}},
          doctorAreas:{select:{area:{select:{id:true,name:true}}}}}
      })),
      prisma.pharmacy.findMany({
        where:{...entityFilter(req.user),active:true},select:{id:true,grade:true,target:true}
      }),
      prisma.hospital.findMany({
        where:{...entityFilter(req.user),active:true},select:{id:true,target:true,category:true}
      })
    ]);
    const {start,end}=cycleBounds(settings);
    const {start:queryStart,end:queryEnd}=periodWindow(
      start,end,req.query?.period||'cycle',req.query?.onDate);
    const doctorIds=doctors.map(d=>d.id);
    const pharmacyIds=pharmacies.map(p=>p.id);
    const hospitalIds=hospitals.map(h=>h.id);
    // One grouped database scan supplies both visit counts and last dates.
    // Each predicate keeps the existing company, representative, cycle,
    // entity-type and authorized-directory scope.
    const entityFilters=[
      ...(doctorIds.length?[Prisma.sql`(v."type"='DOCTOR' AND t."doctorId" IN (${Prisma.join(doctorIds)}))`]:[]),
      ...(pharmacyIds.length?[Prisma.sql`(v."type"='PHARMACY' AND t."pharmacyId" IN (${Prisma.join(pharmacyIds)}))`]:[]),
      ...(hospitalIds.length?[Prisma.sql`(v."type"='HOSPITAL' AND t."hospitalId" IN (${Prisma.join(hospitalIds)}))`]:[])
    ];
    const [stats,personalGoals]=await Promise.all([
      entityFilters.length?prisma.$queryRaw(Prisma.sql`
        WITH selected AS (
          SELECT v."type",v."visitDate",
            CASE v."type"
              WHEN 'DOCTOR' THEN t."doctorId"
              WHEN 'PHARMACY' THEN t."pharmacyId"
              ELSE t."hospitalId"
            END AS "entityId"
          FROM "VisitTarget" t
          INNER JOIN "Visit" v ON v."id"=t."visitId"
          WHERE v."companyId"=${c} AND v."repId"=${req.user.id}
            AND v."visitDate">=${queryStart} AND v."visitDate"<=${queryEnd}
            AND (${Prisma.join(entityFilters,' OR ')})
        )
        SELECT "type","entityId",COUNT(*)::integer AS "count"
          ${home?Prisma.empty:Prisma.sql`, MAX("visitDate") AS "lastVisitDate"`}
        FROM selected
        GROUP BY "type","entityId"
      `):Promise.resolve([]),
      prisma.doctorVisitGoal.findMany({
        where:{companyId:c,scope:'REP',ownerId:req.user.id,cycleStart:start,cycleEnd:end,
          doctorId:{in:doctorIds}},select:{doctorId:true,target:true}
      })
    ]);
    const doctorVisits=new Map(),pharmacyVisits=new Map(),hospitalVisits=new Map();
    const doctorLastVisits={},pharmacyLastVisits={},hospitalLastVisits={};
    const buckets={
      DOCTOR:{counts:doctorVisits,last:doctorLastVisits},
      PHARMACY:{counts:pharmacyVisits,last:pharmacyLastVisits},
      HOSPITAL:{counts:hospitalVisits,last:hospitalLastVisits}
    };
    for(const row of stats){
      const bucket=buckets[row.type];
      if(!bucket||!row.entityId)continue;
      bucket.counts.set(row.entityId,Number(row.count));
      if(!home)bucket.last[row.entityId]=formatDate(row.lastVisitDate);
    }
    const personalTargets=new Map(personalGoals.map(goal=>[goal.doctorId,goal.target]));
    const doctorGoal=doctor=>personalTargets.get(doctor.id)??
      (doctor.grade==='A'?(settings?.frequencyA??4):
        doctor.grade==='B'?(settings?.frequencyB??2):(settings?.frequencyC??1));
    const doctorTargetTotal=doctors.reduce((sum,doctor)=>sum+doctorGoal(doctor),0);
    const doctorCompleted=doctors.reduce((sum,doctor)=>
      sum+Math.min(doctorVisits.get(doctor.id)||0,doctorGoal(doctor)),0);
    // The legacy A-doctor warning also lists the regions involved. Return
    // unique area IDs so the client can show only the rep's assigned regions.
    // Include secondary doctor-area links without double-counting doctors.
    const unvisitedADoctors=doctors.filter(doctor=>
      doctor.grade==='A'&&!doctorVisits.has(doctor.id));
    const unvisitedAAreas=[...new Map(unvisitedADoctors.flatMap(doctor=>
      [doctor.area,...doctor.doctorAreas.map(link=>link.area)])
      .filter(Boolean).map(area=>[area.id,{id:area.id,name:area.name}])).values()]
      .sort((a,b)=>a.name.localeCompare(b.name,'ar'));
    res.json({
      doctors:{total:doctors.length,gradeA:doctors.filter(d=>d.grade==='A').length,
        unvisited:doctors.filter(d=>!doctorVisits.has(d.id)).length,
        unvisitedA:unvisitedADoctors.length,unvisitedAAreas,
        target:doctorTargetTotal,done:doctorCompleted,
        coverage:doctorTargetTotal?Math.round(doctorCompleted/doctorTargetTotal*100):0,
        remainingVisits:Math.max(0,doctorTargetTotal-doctorCompleted)},
      ...(!home?{
      visitCounts:{doctors:Object.fromEntries(doctorVisits),
        pharmacies:Object.fromEntries(pharmacyVisits),hospitals:Object.fromEntries(hospitalVisits)},
      lastVisitDates:{doctors:doctorLastVisits,
        pharmacies:pharmacyLastVisits,hospitals:hospitalLastVisits},
      visitTargets:{
        doctors:Object.fromEntries(doctors.map(doctor=>[doctor.id,doctorGoal(doctor)])),
        pharmacies:Object.fromEntries(pharmacies.map(pharmacy=>[pharmacy.id,pharmacy.target])),
        hospitals:Object.fromEntries(hospitals.map(hospital=>[hospital.id,hospital.target]))
      }}:{}),
      pharmacies:{total:pharmacies.length,
        gradeA:pharmacies.filter(p=>p.grade==='A').length,
        unvisited:pharmacies.filter(p=>!pharmacyVisits.has(p.id)).length},
      hospitals:{total:hospitals.length,
        privateCount:hospitals.filter(h=>h.category==='خاص').length,
        needsVisit:hospitals.filter(h=>(hospitalVisits.get(h.id)||0)<h.target).length}
    });
  });

  // Read-only plan scoped to the authenticated representative's assigned products.
  route('get','/api/rep-plan',async(req,res)=>{
    const view=req.query?.view;
    if(view!==undefined&&view!=='home')throw new HttpError(400,'عرض الخطة غير صحيح');
    res.json(await getRepPlan(req.user,{home:view==='home'}));
  });
}

// The home card needs only the target and active assigned product count.
// Keep team-vs-custom selection identical to the existing full plan.
async function getRepPlan(user,{home=false}={}){
  requireRole(user,['REP']);
  const c=companyId(user);
  if(home){
    const [rep]=await prisma.$queryRaw(Prisma.sql`
      SELECT u."dailyTarget",
        CASE WHEN u."teamId" IS NOT NULL THEN (
          SELECT COUNT(*) FROM "TeamProduct" tp
          JOIN "Product" p ON p.id=tp."productId"
          WHERE tp."teamId"=u."teamId" AND p.active=true
        ) ELSE (
          SELECT COUNT(*) FROM "RepProduct" rp
          JOIN "Product" p ON p.id=rp."productId"
          WHERE rp."repId"=u.id AND p.active=true
        ) END AS "productCount"
      FROM "User" u
      WHERE u.id=${user.id} AND u."companyId"=${c}
        AND u.role='REP' AND u.active=true
    `);
    if(!rep)throw new HttpError(403,'حساب المندوب غير نشط');
    return {dailyTarget:rep.dailyTarget,productCount:Number(rep.productCount)};
  }
    const productFields={id:true,name:true,activeIngredient:true,active:true,
      priority:true,targetSpecialties:true};
    const [settings,rep]=await Promise.all([
      prisma.companySettings.findUnique({where:{companyId:c},
        select:{targetACoverage:true,managerInstructions:true}}),
      prisma.user.findFirst({
      where:{id:user.id,companyId:c,role:'REP',active:true},
      select:{dailyTarget:true,teamId:true,
        team:{select:{name:true,managerInstructions:true,
          products:{include:{product:{select:productFields}}}}},
        repProducts:{include:{product:{select:productFields}}}
      }
    })]);
    if(!rep)throw new HttpError(403,'حساب المندوب غير نشط');
    const links=rep.teamId?(rep.team?.products||[]):rep.repProducts;
    const priorityOrder={PRIMARY:0,SECONDARY:1,SUPPORT:2};
    const stock=await prisma.sampleStock.findMany({where:{companyId:c,holderType:'REP',
      holderId:user.id},select:{productId:true,quantity:true}});
    const balanceByProduct=new Map(stock.map(item=>[item.productId,item.quantity]));
    const products=links.map(link=>link.product).filter(p=>p&&p.active)
      .sort((a,b)=>priorityOrder[a.priority]-priorityOrder[b.priority]||
        a.name.localeCompare(b.name,'ar'))
      .map(product=>({...product,stockQuantity:balanceByProduct.get(product.id)||0}));
    return {dailyTarget:rep.dailyTarget,teamName:rep.team?.name||null,
      source:rep.teamId?'TEAM':'CUSTOM',products,
      targetACoverage:settings?.targetACoverage??80,
      managerInstructions:rep.team?.managerInstructions||settings?.managerInstructions||null};
}
module.exports={registerRepWorkspaceRoutes,getRepPlan};
