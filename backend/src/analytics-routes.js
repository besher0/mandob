'use strict';
const {prisma,HttpError,requireRole,companyId,asDate}=require('./auth');
const {getFrequency,periodWindow}=require('./analytics-service');
const {getAreaCoverage}=require('./area-coverage-service');
const {exportFrequencyXlsx}=require('./report-service');
const {withSpreadsheetWork}=require('./spreadsheet-limiter');
const {validId,formatDate}=require('./route-helpers');

// Read-only analytics endpoints, registered in their original order.
function registerAnalyticsRoutes(route){
  route('get','/api/analytics/frequency.xlsx',async(req,res)=>{
    const output=await withSpreadsheetWork(async()=>{
      const data=await getFrequency(req.user,{
        period:req.query?.period||'cycle',onDate:req.query?.onDate,teamId:req.query?.teamId});
      return exportFrequencyXlsx(data);
    });
    res.setHeader('Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition','attachment; filename="mandob-frequency.xlsx"');
    res.send(Buffer.from(output));
  });
  route('get','/api/analytics/frequency',async(req,res)=>{
    res.json(await getFrequency(req.user,{
      period:req.query?.period||'cycle',onDate:req.query?.onDate,teamId:req.query?.teamId}));
  });
  // One computation for clients that display frequency and area coverage together.
  route('get','/api/analytics/summary',async(req,res)=>{
    const frequency=await getFrequency(req.user,{
      period:req.query?.period||'cycle',onDate:req.query?.onDate,teamId:req.query?.teamId});
    const coverage=await getAreaCoverage(req.user,frequency);
    res.json({frequency,coverage});
  });
  route('get','/api/analytics/area-coverage',async(req,res)=>{
    const frequency=await getFrequency(req.user,{
      period:req.query?.period||'cycle',onDate:req.query?.onDate,teamId:req.query?.teamId});
    res.json(await getAreaCoverage(req.user,frequency));
  });
  route('get','/api/analytics/product-performance',async(req,res)=>{
    requireRole(req.user,['REP']);
    const c=companyId(req.user);
    const frequency=await getFrequency(req.user);
    const start=asDate(frequency.cycleStart),end=asDate(frequency.cycleEnd);
    const {start:queryStart,end:queryEnd}=periodWindow(start,end,
      req.query?.period||'cycle',req.query?.onDate);
    const rep=await prisma.user.findFirst({
      where:{id:req.user.id,companyId:c,role:'REP',active:true},
      select:{teamId:true,
        team:{select:{products:{include:{product:{select:{id:true,name:true,active:true}}}}}},
        repProducts:{include:{product:{select:{id:true,name:true,active:true}}}}}
    });
    if(!rep)throw new HttpError(403,'حساب المندوب غير نشط');
    const assigned=(rep.teamId?(rep.team?.products||[]):rep.repProducts)
      .map(link=>link.product).filter(product=>product?.active)
      .sort((a,b)=>a.name.localeCompare(b.name,'ar'));
    const rows=await prisma.visitProduct.findMany({
      where:{visit:{companyId:c,repId:req.user.id,visitDate:{gte:queryStart,lte:queryEnd}}},
      select:{productId:true,quantity:true,product:{select:{name:true}},
        visit:{select:{visitDate:true}}}
    });
    const stats=new Map(assigned.map(product=>[product.id,{
      id:product.id,name:product.name,assigned:true,promotions:0,quantity:0,lastPromotedAt:null
    }]));
    for(const row of rows){
      if(!stats.has(row.productId))stats.set(row.productId,{
        id:row.productId,name:row.product.name,assigned:false,promotions:0,quantity:0,lastPromotedAt:null
      });
      const item=stats.get(row.productId);
      item.promotions++;
      item.quantity+=row.quantity;
      const date=row.visit.visitDate.toISOString().slice(0,10);
      if(!item.lastPromotedAt||date>item.lastPromotedAt)item.lastPromotedAt=date;
    }
    const items=[...stats.values()].sort((a,b)=>Number(b.assigned)-Number(a.assigned)||
      a.name.localeCompare(b.name,'ar'));
    res.json({
      cycleStart:frequency.cycleStart,cycleEnd:frequency.cycleEnd,
      periodStart:formatDate(queryStart),periodEnd:formatDate(queryEnd),
      totalPromotions:items.reduce((sum,item)=>sum+item.promotions,0),
      totalQuantity:items.reduce((sum,item)=>sum+item.quantity,0),
      items
    });
  });

  route('get','/api/analytics/product-performance/:id',async(req,res)=>{
    requireRole(req.user,['REP']);
    const c=companyId(req.user),productId=validId(req.params.id);
    const product=await prisma.product.findFirst({
      where:{id:productId,companyId:c},select:{id:true,name:true,active:true}
    });
    if(!product)throw new HttpError(404,'الصنف غير موجود');
    const frequency=await getFrequency(req.user);
    const start=asDate(frequency.cycleStart),end=asDate(frequency.cycleEnd);
    const {start:queryStart,end:queryEnd}=periodWindow(start,end,
      req.query?.period||'cycle',req.query?.onDate);
    const rows=await prisma.visitProduct.findMany({
      where:{productId,visit:{companyId:c,repId:req.user.id,visitDate:{gte:queryStart,lte:queryEnd}}},
      orderBy:[{visit:{visitDate:'desc'}},{createdAt:'desc'}],
      select:{quantity:true,createdAt:true,visit:{
        select:{id:true,type:true,visitDate:true,locationAccuracy:true,
          targets:{select:{
            doctor:{select:{name:true}},pharmacy:{select:{name:true}},
            hospital:{select:{name:true}},areaAtVisit:{select:{name:true}}
          }}
        }
      }}
    });
    res.json({
      id:product.id,name:product.name,cycleStart:frequency.cycleStart,cycleEnd:frequency.cycleEnd,
      promotions:rows.length,quantity:rows.reduce((sum,row)=>sum+row.quantity,0),
      rows:rows.map(row=>({
        visitId:row.visit.id,type:row.visit.type,
        visitDate:row.visit.visitDate.toISOString().slice(0,10),
        quantity:row.quantity,locationAccuracy:row.visit.locationAccuracy,
        targets:row.visit.targets.map(target=>({
          name:target.doctor?.name||target.pharmacy?.name||target.hospital?.name||'—',
          areaName:target.areaAtVisit?.name||null
        }))
      }))
    });
  });

  route('get','/api/analytics/cycles',async(req,res)=>{
    requireRole(req.user,['REP']);
    const c=companyId(req.user);
    const settings=await prisma.companySettings.findUnique({where:{companyId:c}});
    const stored=await prisma.cycle.findMany({
      where:{companyId:c},orderBy:[{startDate:'desc'},{endDate:'desc'}],take:24
    });
    const goalPeriods=await prisma.doctorVisitGoal.findMany({
      where:{companyId:c},
      distinct:['cycleStart','cycleEnd'],
      select:{cycleStart:true,cycleEnd:true},
      orderBy:{cycleStart:'desc'},take:24
    });
    const periods=new Map();
    function addPeriod(start,end){
      if(!start||!end)return;
      const a=new Date(start),b=new Date(end);
      const key=a.toISOString().slice(0,10)+'|'+b.toISOString().slice(0,10);
      periods.set(key,{start:a,end:b});
    }
    if(settings?.cycleStart&&settings?.cycleEnd)addPeriod(settings.cycleStart,settings.cycleEnd);
    for(const cycle of stored)addPeriod(cycle.startDate,cycle.endDate);
    for(const goal of goalPeriods)addPeriod(goal.cycleStart,goal.cycleEnd);
    const sorted=[...periods.values()].sort((a,b)=>b.start.getTime()-a.start.getTime()).slice(0,12);
    const currentStart=settings?.cycleStart?.toISOString().slice(0,10)||null;
    const currentEnd=settings?.cycleEnd?.toISOString().slice(0,10)||null;
    const readPeriod=async(period)=>{
      const whereVisit={companyId:c,repId:req.user.id,
        visitDate:{gte:period.start,lte:period.end}};
      const [visits,targets,productStats]=await Promise.all([
        prisma.visit.count({where:whereVisit}),
        prisma.visitTarget.findMany({
          where:{visit:whereVisit},
          select:{doctorId:true,areaIdAtVisit:true}
        }),
        prisma.visitProduct.aggregate({
          where:{visit:whereVisit},_count:{_all:true},_sum:{quantity:true}
        })
      ]);
      const doctors=new Set(targets.map(row=>row.doctorId).filter(Boolean));
      const areas=new Set(targets.map(row=>row.areaIdAtVisit).filter(Boolean));
      const startDate=period.start.toISOString().slice(0,10);
      const endDate=period.end.toISOString().slice(0,10);
      return {
        startDate,endDate,current:startDate===currentStart&&endDate===currentEnd,
        visits,targets:targets.length,uniqueDoctors:doctors.size,areas:areas.size,
        productPromotions:productStats._count._all,
        quantity:productStats._sum.quantity||0
      };
    };
    // Bound concurrency to two periods (up to six reads) to avoid pool spikes.
    const items=[];
    for(let i=0;i<sorted.length;i+=2){
      items.push(...await Promise.all(sorted.slice(i,i+2).map(readPeriod)));
    }
    res.json({items});
  });

  route('get','/api/analytics/rep-overview',async(req,res)=>{
    requireRole(req.user,['REP']);
    const frequency=await getFrequency(req.user,{
      period:req.query?.period||'cycle',onDate:req.query?.onDate});
    const coverage=await getAreaCoverage(req.user,frequency);
    res.json({frequency,coverage});
  });
}
module.exports={registerAnalyticsRoutes};
