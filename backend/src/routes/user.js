'use strict';
const {prisma,HttpError,companyId,scope,requireString,safeInt,hashPasswordAsync,publicUser}=require('../auth');
const {validId}=require('../route-helpers');
const {checkedPatch,checkedInput}=require('../request-validation');
const {ADMIN,MANAGEMENT,optionalPage,safeList,onlyCompany,auditWrite,parseRepOptions}=require('../route-policy');

function registerUserRoutes(route){
  // Bounded company-admin-only representative directory. Search and province
  // filters run inside PostgreSQL before paging to reduce payload and DB reads.
  route('get','/api/company/reps',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    const limit=safeInt(req.query.limit??20,'limit',1,50);
    const offset=safeInt(req.query.offset??0,'offset',0,100000);
    if(req.query.q!==undefined&&typeof req.query.q!=='string')
      throw new HttpError(400,'البحث غير صالح');
    const q=String(req.query.q||'').trim();
    if(q.length>120)throw new HttpError(400,'البحث طويل جداً');
    const provinceId=req.query.provinceId?validId(req.query.provinceId):null;
    if(provinceId&&!await prisma.province.findFirst({where:{id:provinceId,companyId:c},select:{id:true}}))
      throw new HttpError(400,'المحافظة غير تابعة للشركة');
    const areaId=req.query.areaId?validId(req.query.areaId):null;
    const status=req.query.status||'all';
    if(!['all','active','inactive'].includes(status))throw new HttpError(400,'حالة غير صالحة');
    if(areaId&&!await prisma.area.findFirst({where:{id:areaId,companyId:c},select:{id:true}}))
      throw new HttpError(400,'المنطقة غير تابعة للشركة');
    const where={companyId:c,role:'REP',
      ...(areaId?{repAreas:{some:{areaId}}}:{}),
      ...(status==='all'?{}:{active:status==='active'}),
      ...(q?{OR:[{name:{contains:q,mode:'insensitive'}},
        {username:{contains:q,mode:'insensitive'}}]}:{}),
      ...(provinceId?{AND:[{OR:[
        {team:{provinceId}},
        {repAreas:{some:{area:{provinceId}}}}
      ]}]}:{})};
    const [total,items,matchingReps,settings]=await Promise.all([
      prisma.user.count({where}),
      prisma.user.findMany({where,select:{
        id:true,name:true,username:true,active:true,teamId:true,dailyTarget:true,
        team:{select:{id:true,name:true,province:{select:{id:true,name:true}}}},
        repAreas:{select:{areaId:true,area:{select:{id:true,name:true,
          province:{select:{id:true,name:true}},city:true}}}}
      },orderBy:[{name:'asc'},{id:'asc'}],take:limit,skip:offset}),
      prisma.user.findMany({where,select:{id:true,dailyTarget:true}}),
      prisma.companySettings.findUnique({where:{companyId:c},select:{workingDays:true}})
    ]);
    const {managerActivityWindow}=require('../manager-activity-window');
    const onDate=require('../auth').asDate(req.query.onDate||new Date().toISOString().slice(0,10));
    const {start,end}=managerActivityWindow(onDate);
    const ids=matchingReps.map(rep=>rep.id);
    const {Prisma}=require('@prisma/client');
    const [weekly,last]=await Promise.all([
      ids.length?prisma.$queryRaw`SELECT v."repId" AS "repId", COUNT(t."id")::integer AS "count"
        FROM "Visit" v INNER JOIN "VisitTarget" t ON t."visitId"=v."id"
        WHERE v."companyId"=${c} AND v."repId" IN (${Prisma.join(ids)})
          AND v."visitDate">=${start} AND v."visitDate"<=${end}
        GROUP BY v."repId"`:[],
      prisma.visit.groupBy({by:['repId'],where:{companyId:c,repId:{in:items.map(rep=>rep.id)}},_max:{visitDate:true}})
    ]);
    const counts=new Map(weekly.map(row=>[row.repId,row.count]));
    const dates=new Map(last.map(row=>[row.repId,row._max.visitDate?.toISOString().slice(0,10)||null]));
    const workingDays=new Set(Array.isArray(settings?.workingDays)?settings.workingDays:[0,1,2,3,4,6]);
    let elapsed=0;
    for(let d=new Date(start);d<=onDate;d.setUTCDate(d.getUTCDate()+1))
      if(workingDays.has(d.getUTCDay()))elapsed++;
    const weeklyAverage=matchingReps.length&&elapsed?Math.round(matchingReps.reduce((sum,rep)=>{
      const goal=Number(rep.dailyTarget||8)*elapsed;
      return sum+(goal?Math.min(100,Math.round((counts.get(rep.id)||0)/goal*100)):0);
    },0)/matchingReps.length):null;
    res.json({items:items.map(rep=>({...rep,weeklyVisits:counts.get(rep.id)||0,
      lastActivity:dates.get(rep.id)||null})),weeklyAverage,total,limit,offset,hasMore:offset+items.length<total});
  });
  route('get','/api/users',async(req,res)=>{
    onlyCompany(req,MANAGEMENT);
    const where=req.user.role==='TEAM_MANAGER'?
      {companyId:req.user.companyId,teamId:req.user.teamId||'__UNASSIGNED__'}:
      {companyId:req.user.companyId};
    const people=await prisma.user.findMany({where,select:{id:true,name:true,username:true,role:true,
      teamId:true,managedTeams:{select:{teamId:true}},active:true,dailyTarget:true,annualLeaveBalance:true,
      specialtyMode:true,repSpecialties:true,
      repProducts:{include:{product:{select:{id:true,name:true}}}},
      team:{select:{specialties:true,products:{include:{product:{select:{id:true,name:true}}}}}},
      repAreas:{include:{area:true}}},orderBy:[{name:'asc'},{id:'asc'}],
      ...optionalPage(req.query)});
    res.json(people);
  });
  route('post','/api/users',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    checkedInput(req.body,['role','teamId','teamIds','name','username','password','areaIds',
      'specialtyMode','customSpecialties','customProductIds','provinceId']);
    const {role,teamId}=req.body||{};
    // Legacy company-manager forms may submit a province with the manager.
    // Managers belong to teams (possibly in different provinces); never create
    // an independent manager-province assignment from this optional field.
    const provinceId=req.body?.provinceId?validId(req.body.provinceId):null;
    if(req.body?.provinceId!==undefined&&role!=='TEAM_MANAGER')
      throw new HttpError(400,'المحافظة في هذا الطلب مخصصة لمدير الفريق');
    if(role==='PRODUCT_MANAGER'&&(teamId||req.body.teamIds!==undefined||req.body.areaIds?.length))throw new HttpError(400,'مدير المنتج لا يرتبط بفريق أو منطقة');
    if(!['REP','TEAM_MANAGER','PRODUCT_MANAGER'].includes(role))throw new HttpError(400,'دور غير مسموح');
    const name=requireString(req.body?.name,'name');
    const username=requireString(req.body?.username,'username',150);
    const passwordHash=await hashPasswordAsync(req.body?.password);
    const areas=safeList(req.body?.areaIds||[]);
    if(role==='REP' && req.body?.teamIds!==undefined)
      throw new HttpError(400,'قائمة الفرق مخصصة لمدير الفريق');
    const managerTeamIds=role==='TEAM_MANAGER'?
      (req.body?.teamIds!==undefined?safeList(req.body.teamIds):
        teamId?[validId(teamId)]:[]):[];
    if(role==='TEAM_MANAGER'&&teamId&&managerTeamIds.length&&
      !managerTeamIds.includes(teamId))
      throw new HttpError(400,'الفريق الأساسي ليس ضمن الفرق المعينة');
    const team=teamId?await prisma.team.findFirst({where:{id:validId(teamId),companyId:c}}):null;
    if(teamId&&!team)throw new HttpError(400,'الفريق غير تابع للشركة');
    if(provinceId&&!await prisma.province.findFirst({where:{id:provinceId,companyId:c}}))
      throw new HttpError(400,'المحافظة غير تابعة للشركة');
    const validAreas=await prisma.area.count({where:{companyId:c,id:{in:areas}}});
    if(validAreas!==areas.length)throw new HttpError(400,'منطقة غير تابعة للشركة');
    const options=parseRepOptions(req.body||{},role,team?.id||null);
    const user=await auditWrite(req.user,'CREATE','USER',v=>v.id,async tx=>{
      if(managerTeamIds.length){
        const count=await tx.team.count({where:{companyId:c,id:{in:managerTeamIds}}});
        if(count!==managerTeamIds.length)throw new HttpError(403,'فريق خارج الشركة');
        if(provinceId){
          const matches=await tx.team.count({where:{
            companyId:c,id:{in:managerTeamIds},provinceId
          }});
          if(matches!==managerTeamIds.length)
            throw new HttpError(400,'المحافظة المحددة لا تطابق محافظة الفرق المختارة');
        }
        const assigned=await tx.managerTeamAssignment.count({where:{
          teamId:{in:managerTeamIds}}});
        if(assigned)throw new HttpError(409,'يوجد مدير آخر معين لأحد الفرق المختارة');
      }
      if(options.products?.length &&
        await tx.product.count({where:{companyId:c,active:true,id:{in:options.products}}})!==options.products.length)
        throw new HttpError(400,'منتج مخصص خارج الشركة أو غير نشط');
      return tx.user.create({data:{companyId:c,role,name,username,passwordHash,
        teamId:role==='TEAM_MANAGER'?(managerTeamIds[0]||null):team?.id,
        managedTeams:role==='TEAM_MANAGER'&&managerTeamIds.length?
          {create:managerTeamIds.map(teamId=>({team:{connect:{id:teamId}}}))}:undefined,
        specialtyMode:options.mode||'TEAM',
        repAreas:{create:areas.map(areaId=>({areaId}))},
        repSpecialties:{create:(options.mode==='CUSTOM'?options.specialties||[]:[]).map(specialty=>({specialty}))},
        repProducts:{create:(options.products||[]).map(productId=>({productId}))}
      }});
    },{isolationLevel:'Serializable'});
    res.status(201).json({user:publicUser(user)});
  });
  // Company-owned assignment replaces the full manager scope atomically.
  // The manager cannot grant themselves access by calling this endpoint.
  route('patch','/api/users/:id/manager-teams',async(req,res)=>{
    const c=onlyCompany(req,ADMIN),id=validId(req.params.id);
    checkedInput(req.body,['teamIds']);
    const teamIds=safeList(req.body?.teamIds);
    const result=await auditWrite(req.user,'UPDATE','MANAGER_TEAMS',id,async tx=>{
      const manager=await tx.user.findFirst({where:{id,companyId:c,role:'TEAM_MANAGER'}});
      if(!manager)throw new HttpError(404,'مدير الفريق غير موجود');
      if(teamIds.length!==await tx.team.count({where:{companyId:c,id:{in:teamIds}}}))
        throw new HttpError(403,'تعيين فريق من شركة أخرى غير مسموح');
      if(await tx.managerTeamAssignment.count({where:{
        teamId:{in:teamIds},managerId:{not:id}}}))
        throw new HttpError(409,'يوجد مدير آخر معين لأحد الفرق المختارة');
      await tx.managerTeamAssignment.deleteMany({where:{managerId:id}});
      if(teamIds.length)await tx.managerTeamAssignment.createMany({
        data:teamIds.map(teamId=>({managerId:id,teamId}))});
      const primary=teamIds.includes(manager.teamId)?manager.teamId:teamIds[0]||null;
      await tx.user.update({where:{id},data:{teamId:primary}});
      // A removed assignment is never retained in any logged-in session.
      await tx.authSession.updateMany({where:{userId:id},data:{activeManagerTeamId:null}});
      return {teamIds,primaryTeamId:primary};
    },{isolationLevel:'Serializable'});
    res.json(result);
  });
  route('patch','/api/users/:id',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    const id=validId(req.params.id);
    const payload=checkedPatch(req.body,['name','dailyTarget','annualLeaveBalance',
      'active','teamId','teamIds','areaIds','specialtyMode','customSpecialties','customProductIds']);
    const existing=await prisma.user.findFirst({where:{id,companyId:c,role:{in:['REP','TEAM_MANAGER']}}});
    if(!existing)throw new HttpError(404,'المستخدم غير موجود');
    const data={};
    const managerTeamIds=payload.teamIds===undefined?null:safeList(payload.teamIds);
    if(managerTeamIds!==null&&existing.role!=='TEAM_MANAGER')
      throw new HttpError(400,'قائمة فرق المدير ليست للمندوب');
    if(managerTeamIds!==null){
      const count=await prisma.team.count({where:{companyId:c,id:{in:managerTeamIds}}});
      if(count!==managerTeamIds.length)
        throw new HttpError(403,'فريق خارج الشركة');
      data.teamId=managerTeamIds.includes(existing.teamId)?
        existing.teamId:managerTeamIds[0]||null;
    }
    if(payload.name!==undefined)data.name=requireString(payload.name,'name');
    if(payload.dailyTarget!==undefined)data.dailyTarget=safeInt(payload.dailyTarget,'dailyTarget',1,100);
    if(payload.annualLeaveBalance!==undefined)data.annualLeaveBalance=safeInt(payload.annualLeaveBalance,'annualLeaveBalance',0,365);
    if(payload.active!==undefined){
      if(typeof payload.active!=='boolean')throw new HttpError(400,'active');
      data.active=payload.active;
    }
    if(payload.teamId!==undefined){
      if(existing.role==='TEAM_MANAGER')
        throw new HttpError(400,'استخدم تعيين الفرق من مدير الشركة لتعديل فرق المدير');
      if(payload.teamId===null)data.teamId=null;
      else {
        const team=await prisma.team.findFirst({where:{id:validId(payload.teamId),companyId:c}});
        if(!team)throw new HttpError(400,'الفريق غير موجود');
        data.teamId=team.id;
      }
    }
    const teamAfter=data.teamId===undefined?existing.teamId:data.teamId;
    const options=parseRepOptions(payload,existing.role,teamAfter);
    const effectiveMode=options.mode||existing.specialtyMode||'TEAM';
    if(effectiveMode==='TEAM' && options.specialties?.length)
      throw new HttpError(400,'الاختصاصات المخصصة تتطلب وضع CUSTOM');
    if(options.mode!==undefined)data.specialtyMode=options.mode;
    const areaIds=payload.areaIds===undefined?null:safeList(payload.areaIds);
    if(areaIds){
      const validAreas=await prisma.area.count({where:{companyId:c,id:{in:areaIds}}});
      if(validAreas!==areaIds.length)throw new HttpError(400,'منطقة غير تابعة للشركة');
    }
    const user=await auditWrite(req.user,'UPDATE','USER',id,async(tx)=>{
      const updated=await tx.user.update({where:{id},data});
      if(managerTeamIds!==null){
        if(await tx.managerTeamAssignment.count({where:{
          teamId:{in:managerTeamIds},managerId:{not:id}}}))
          throw new HttpError(409,'يوجد مدير آخر معين لأحد الفرق المختارة');
        // Only COMPANY_ADMIN can change an assigned team list, in one audit
        // transaction with user settings. No partial privilege updates.
        await tx.managerTeamAssignment.deleteMany({where:{managerId:id}});
        if(managerTeamIds.length)await tx.managerTeamAssignment.createMany({
          data:managerTeamIds.map(teamId=>({managerId:id,teamId}))});
        await tx.authSession.updateMany({where:{userId:id},data:{activeManagerTeamId:null}});
      }
      if(areaIds!==null){
        await tx.repArea.deleteMany({where:{repId:id}});
        if(areaIds.length)await tx.repArea.createMany({data:areaIds.map(areaId=>({repId:id,areaId}))});
      }
      if(existing.role==='REP'){
        // The legacy team-mode uses team products, while unassigned reps may choose their own.
        if(options.products!==null){
          if(options.products.length!==await tx.product.count({
            where:{companyId:c,active:true,id:{in:options.products}}
          }))throw new HttpError(400,'منتج مخصص خارج الشركة أو غير نشط');
          await tx.repProduct.deleteMany({where:{repId:id}});
          if(options.products.length)await tx.repProduct.createMany({
            data:options.products.map(productId=>({repId:id,productId}))
          });
        }else if(teamAfter && payload.teamId!==undefined){
          await tx.repProduct.deleteMany({where:{repId:id}});
        }
        if(options.mode==='TEAM'||options.specialties!==null){
          await tx.repSpecialty.deleteMany({where:{repId:id}});
          if(options.mode!=='TEAM'&&options.specialties?.length)await tx.repSpecialty.createMany({
            data:options.specialties.map(specialty=>({repId:id,specialty}))
          });
        }
      }
      if(payload.active===false)await tx.authSession.deleteMany({where:{userId:id}});
      return updated;
    },{isolationLevel:'Serializable'});
    res.json({user:publicUser(user)});
  });
}
module.exports={registerUserRoutes};
