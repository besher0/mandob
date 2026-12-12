'use strict';
const {prisma,HttpError,requireRole,companyId,asDate,requireString,safeInt,hashPasswordAsync,publicUser}=require('../auth');
const {validId,formatDate,requireCompany}=require('../route-helpers');
const {teamRepCriteria,managerCanSeeRep}=require('../medical-scope');
const {doctorTargetWhere}=require('../doctor-access');
const {checkedPatch,checkedInput}=require('../request-validation');
const {safeList,auditWrite,normalizedStringList,parseRepOptions,teamRelations}=require('../route-policy');

function registerManagerRepRoutes(route){
  // Legacy representative-targeted directory, read-only and scoped to role/company.
  // This does not change the existing tour submission contract.
  route('get','/api/reps/:repId/doctors',async(req,res)=>{
    const c=requireCompany(req),id=validId(req.params.repId);
    const rep=await prisma.user.findFirst({
      where:{id,companyId:c,role:'REP'},
      include:{repSpecialties:true,team:{include:{specialties:true}}}
    });
    if(!rep)throw new HttpError(404,'المندوب غير موجود');
    if(!managerCanSeeRep(req.user,rep))throw new HttpError(403,'غير مسموح بعرض أطباء المندوب');
    const where=doctorTargetWhere(rep,c);
    if(!where)return res.json([]);
    // Opt-in paging keeps the old no-query response contract for existing clients.
    const q=req.query||{},paged=q.limit!==undefined||q.offset!==undefined;
    const take=paged?safeInt(q.limit??500,'limit',1,500):1001;
    const skip=paged?safeInt(q.offset??0,'offset',0,100000):0;
    const doctors=await prisma.doctor.findMany({where,
      include:{area:{select:{id:true,name:true}},
        doctorAreas:{include:{area:{select:{id:true,name:true}}}}},
      orderBy:[{name:'asc'},{id:'asc'}],take,skip});
    if(!paged&&doctors.length>1000)
      throw new HttpError(413,'عدد الأطباء كبير، يلزم تقسيم القائمة');
    res.json(doctors);
  });
  // The old weekly counter counted targets, not number of submitted tours.
  // Saturdays begin the week, as in the legacy app. Use a calendar reference date
  // so browser timezone cannot silently change the requested week.
  route('get','/api/weekly-visits-count',async(req,res)=>{
    const c=requireCompany(req);
    const requested=req.query?.repId||(req.user.role==='REP'?req.user.id:null);
    const repId=validId(requested);
    const rep=await prisma.user.findFirst({where:{id:repId,companyId:c,role:'REP'},
      select:{id:true,companyId:true,role:true,teamId:true}});
    if(!rep)throw new HttpError(404,'المندوب غير موجود');
    if(!managerCanSeeRep(req.user,rep))throw new HttpError(403,'غير مسموح بعرض زيارات المندوب');
    const date=asDate(req.query?.onDate||new Date().toISOString().slice(0,10));
    const start=new Date(date);
    start.setUTCDate(date.getUTCDate()-((date.getUTCDay()+1)%7));
    const end=new Date(start);
    end.setUTCDate(start.getUTCDate()+6);
    const where={companyId:c,repId,visitDate:{gte:start,lte:end}};
    const [visits,count]=await Promise.all([
      prisma.visit.count({where}),
      prisma.visitTarget.count({where:{visit:where}})
    ]);
    res.json({repId,start:formatDate(start),end:formatDate(end),visits,count});
  });
  // Restored manager dashboard: precise calendar-week activity, rather than
  // counting every historical visit that happened on the same weekday.
  // Managers may assign representatives only to teams they manage.
  // Recheck assignments within the audited transaction.
  async function managedRepTeam(tx,user,teamId){
    const manager=await tx.user.findFirst({where:{id:user.id,companyId:companyId(user),role:'TEAM_MANAGER',active:true},select:{teamId:true,managedTeams:{select:{teamId:true}}}});
    const ids=manager?.managedTeams.map(link=>link.teamId)||[];
    if(!ids.length&&manager?.teamId)ids.push(manager.teamId);
    if(!ids.includes(teamId)||!await tx.team.findFirst({where:{id:teamId,companyId:companyId(user)},select:{id:true}}))
      throw new HttpError(403,'الفريق خارج صلاحياتك');
  }
  route('post','/api/manager/reps',async(req,res)=>{
    requireRole(req.user,['TEAM_MANAGER']);
    const c=companyId(req.user),teamId=req.body?.teamId===undefined?req.user.teamId:validId(req.body.teamId);
    if(!teamId)throw new HttpError(403,'ليس لديك فريق معين');
    checkedInput(req.body,['name','username','password','dailyTarget','areaIds',
      'specialtyMode','customSpecialties','teamId']);
    const name=requireString(req.body?.name,'اسم المندوب');
    const username=requireString(req.body?.username,'اسم المستخدم',150);
    const passwordHash=await hashPasswordAsync(req.body?.password);
    const dailyTarget=safeInt(req.body?.dailyTarget??8,'الهدف اليومي',1,100);
    const areaIds=safeList(req.body?.areaIds??[]);
    const options=parseRepOptions(req.body,'REP',teamId);
    if(options.mode==='TEAM'&&options.specialties?.length)
      throw new HttpError(400,'الاختصاصات المخصصة تتطلب CUSTOM');
    const created=await auditWrite(req.user,'CREATE','USER',row=>row.id,async tx=>{
      await managedRepTeam(tx,req.user,teamId);
      if(areaIds.length){
        const available=await tx.area.count({where:{id:{in:areaIds},companyId:c,
          repAreas:{some:{rep:{companyId:c,role:'REP',teamId}}}}});
        if(available!==areaIds.length)
          throw new HttpError(403,'يمكنك استخدام المناطق الموزعة لفريقك فقط');
      }
      return tx.user.create({data:{companyId:c,teamId,role:'REP',name,username,
        passwordHash,dailyTarget,
        specialtyMode:options.mode||'TEAM',
        ...(areaIds.length?{repAreas:{create:areaIds.map(areaId=>({areaId}))}}:{}),
        ...(options.specialties?.length?{
          repSpecialties:{create:options.specialties.map(specialty=>({specialty}))}}:{})
      }});
    },{isolationLevel:'Serializable'});
    res.status(201).json({user:publicUser(created)});
  });
  route('patch','/api/manager/reps/:id',async(req,res)=>{
    requireRole(req.user,['TEAM_MANAGER']);
    const c=companyId(req.user),id=validId(req.params.id);
    const p=checkedPatch(req.body,['name','dailyTarget','annualLeaveBalance',
      'areaIds','specialtyMode','customSpecialties','active','teamId']);
    const data={};
    if(p.teamId!==undefined)data.teamId=validId(p.teamId);
    if(p.active!==undefined){
      if(typeof p.active!=='boolean')throw new HttpError(400,'حالة المندوب غير صالحة');
      data.active=p.active;
    }
    if(p.name!==undefined)data.name=requireString(p.name,'اسم المندوب');
    if(p.dailyTarget!==undefined)data.dailyTarget=safeInt(p.dailyTarget,'الهدف اليومي',1,100);
    if(p.annualLeaveBalance!==undefined)data.annualLeaveBalance=
      safeInt(p.annualLeaveBalance,'رصيد الإجازة',0,365);
    const ids=p.areaIds===undefined?null:safeList(p.areaIds);
    const options=parseRepOptions(p,'REP',data.teamId||req.user.teamId);
    if(options.mode!==undefined)data.specialtyMode=options.mode;
    if(!Object.keys(data).length&&ids===null&&
      options.specialties===null)throw new HttpError(400,'لا توجد تغييرات');
    const updated=await auditWrite(req.user,'UPDATE','USER',id,async tx=>{
      const rep=await tx.user.findFirst({
        where:{id,...teamRepCriteria(req.user)},
        select:{id:true,teamId:true,specialtyMode:true}});
      if(!rep)throw new HttpError(404,'المندوب غير موجود بفريقك');
      await managedRepTeam(tx,req.user,rep.teamId);
      const targetTeamId=data.teamId||rep.teamId;
      await managedRepTeam(tx,req.user,targetTeamId);
      const mode=options.mode||rep.specialtyMode;
      if(mode==='TEAM'&&options.specialties?.length)
        throw new HttpError(400,'الاختصاصات المخصصة تتطلب CUSTOM');
      if(ids!==null && ids.length){
        const existing=await tx.area.count({where:{id:{in:ids},companyId:c,
          repAreas:{some:{OR:[{repId:id},{rep:{companyId:c,role:'REP',teamId:targetTeamId}}]}}}});
        if(existing!==ids.length)
          throw new HttpError(403,'المناطق يجب أن تكون ضمن مناطق الفريق');
      }
      const result=await tx.user.update({where:{id},data});
      if(ids!==null){
        await tx.repArea.deleteMany({where:{repId:id}});
        if(ids.length)await tx.repArea.createMany({data:ids.map(areaId=>({repId:id,areaId}))});
      }
      if(options.mode==='TEAM'||options.specialties!==null){
        await tx.repSpecialty.deleteMany({where:{repId:id}});
        if(options.mode!=='TEAM'&&options.specialties?.length)
          await tx.repSpecialty.createMany({data:options.specialties.map(specialty=>({
            repId:id,specialty}))});
      }
      return result;
    },{isolationLevel:'Serializable'});
    res.json({user:publicUser(updated)});
  });
  route('patch','/api/manager/team',async(req,res)=>{
    requireRole(req.user,['TEAM_MANAGER']);
    const c=companyId(req.user),id=req.user.teamId;
    if(!id)throw new HttpError(403,'ليس لديك فريق معين');
    const p=checkedPatch(req.body,['name','specialties','productIds']);
    const changes={};
    if(p.name!==undefined)changes.name=requireString(p.name,'اسم الفريق');
    const specialties=p.specialties===undefined?null:normalizedStringList(p.specialties);
    const productIds=p.productIds===undefined?null:safeList(p.productIds);
    if(!Object.keys(changes).length&&specialties===null&&productIds===null)
      throw new HttpError(400,'لا توجد تغييرات');
    const team=await auditWrite(req.user,'UPDATE','TEAM',id,async tx=>{
      const owned=await tx.team.findFirst({where:{id,companyId:c}});
      if(!owned)throw new HttpError(404,'الفريق غير موجود');
      if(productIds!==null){
        const count=await tx.product.count({where:{companyId:c,active:true,id:{in:productIds}}});
        if(count!==productIds.length)throw new HttpError(400,'أصناف غير صالحة');
      }
      await tx.team.update({where:{id},data:changes});
      if(specialties!==null){
        await tx.teamSpecialty.deleteMany({where:{teamId:id}});
        if(specialties.length)await tx.teamSpecialty.createMany({
          data:specialties.map(specialty=>({teamId:id,specialty}))});
      }
      if(productIds!==null){
        await tx.teamProduct.deleteMany({where:{teamId:id}});
        if(productIds.length)await tx.teamProduct.createMany({
          data:productIds.map(productId=>({teamId:id,productId}))});
      }
      return tx.team.findUnique({where:{id},include:teamRelations});
    },{isolationLevel:'Serializable'});
    res.json(team);
  });

}
module.exports={registerManagerRepRoutes};
