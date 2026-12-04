'use strict';
const {prisma,HttpError,requireRole,companyId,requireString}=require('../auth');
const {getFrequency}=require('../analytics-service');
const {validId}=require('../route-helpers');
const {checkedPatch,checkedInput}=require('../request-validation');
const {ADMIN,MANAGEMENT,optionalPage,safeList,onlyCompany,auditWrite,normalizedStringList,teamRelations}=require('../route-policy');

function registerTeamRoutes(route){
  route('get','/api/teams',async(req,res)=>{
    const c=onlyCompany(req,MANAGEMENT);
    const where=req.user.role==='TEAM_MANAGER'?{id:req.user.teamId||'__UNASSIGNED__',companyId:c}:{companyId:c};
    const teams=await prisma.team.findMany({where,include:teamRelations,
      orderBy:[{name:'asc'},{id:'asc'}],...optionalPage(req.query)});
    res.json(teams);
  });
  // Legacy manager 'teams' page: the company admin assigns membership, not
  // the team manager. This endpoint never exposes another company's teams.
  route('get','/api/manager/assigned-teams',async(req,res)=>{
    requireRole(req.user,['TEAM_MANAGER']);
    const c=companyId(req.user),ids=req.user.managedTeamIds||[];
    if(!ids.length)return res.json({teams:[],activeTeamId:null});
    const [teams,frequency,repAreas]=await Promise.all([
      prisma.team.findMany({
        where:{companyId:c,id:{in:ids}},
        include:{...teamRelations,users:{
          where:{companyId:c,role:'REP'},
          select:{id:true,name:true}
        }},orderBy:[{name:'asc'},{id:'asc'}]}),
      // Reuse the exact same doctor quotas and historical team attribution as
      // the team's frequency report. Never average percentages across areas.
      getFrequency(req.user,{teamIds:ids}),
      prisma.repArea.findMany({
        where:{rep:{companyId:c,role:'REP',teamId:{in:ids}}},
        select:{rep:{select:{teamId:true}},
          area:{select:{id:true,name:true,city:true}}}
      })
    ]);
    const totals=new Map(ids.map(id=>[id,{target:0,done:0,doctorIds:new Set()}]));
    for(const item of frequency.items||[]){
      const total=totals.get(item.teamId);
      if(!total||total.doctorIds.has(item.id))continue;
      total.doctorIds.add(item.id);
      const goal=Number(item.target)||0;
      total.target+=goal;
      total.done+=Math.min(Number(item.done)||0,goal);
    }
    // Team has no official provinceId in the legacy schema. Show only actual
    // cities recorded on CURRENT representative area assignments; when no
    // city is recorded, leave province unknown rather than fabricating one.
    const places=new Map(ids.map(id=>[id,new Set()]));
    const areasByTeam=new Map(ids.map(id=>[id,new Map()]));
    for(const row of repAreas){
      const name=row.area?.city?.trim();
      const teamId=row.rep?.teamId;
      if(name&&places.has(teamId))places.get(teamId).add(name);
      if(row.area&&areasByTeam.has(teamId))areasByTeam.get(teamId).set(row.area.id,row.area);
    }
    res.json({teams:teams.map(team=>{
      const total=totals.get(team.id);
      return {...team,
        areas:[...(areasByTeam.get(team.id)?.values()||[])].sort((a,b)=>a.name.localeCompare(b.name,'ar')),
        coverage:total?.target?Math.round(total.done/total.target*100):0,
        coverageDone:total?.done||0,coverageTarget:total?.target||0,
        provinceNames:[...(places.get(team.id)||[])].sort((a,b)=>a.localeCompare(b,'ar'))};
    }),activeTeamId:req.user.teamId});
  });
  // V2 parity: a manager may create a new team in their own company, but
  // is assigned to that team automatically and receives no access to others.
  // Historic visits and all existing team assignments remain untouched.
  route('post','/api/manager/teams',async(req,res)=>{
    requireRole(req.user,['TEAM_MANAGER']);
    const c=companyId(req.user);
    checkedInput(req.body,['name','specialties','productIds']);
    const name=requireString(req.body?.name,'اسم الفريق',120);
    const specialties=normalizedStringList(req.body?.specialties??[]);
    const productIds=safeList(req.body?.productIds??[]);
    const team=await auditWrite(req.user,'CREATE','TEAM',value=>value.id,async tx=>{
      const manager=await tx.user.findFirst({where:{
        id:req.user.id,companyId:c,role:'TEAM_MANAGER',active:true
      },select:{id:true,teamId:true,managedTeams:{select:{teamId:true}}}});
      if(!manager)throw new HttpError(403,'مدير الفريق غير نشط');
      // Legacy accounts sometimes have a valid primary teamId but have not
      // yet received their join-table backfill. The first new assignment must
      // not cause that existing team to disappear from the manager session.
      // Only preserve this legacy fallback if there are NO join assignments:
      // a previously revoked team must never be silently granted again.
      if(!manager.managedTeams.length&&manager.teamId){
        const legacyTeam=await tx.team.findFirst({
          where:{id:manager.teamId,companyId:c},select:{id:true}
        });
        if(legacyTeam)await tx.managerTeamAssignment.createMany({
          data:[{managerId:manager.id,teamId:legacyTeam.id}],
          skipDuplicates:true
        });
      }
      if(productIds.length!==await tx.product.count({
        where:{id:{in:productIds},companyId:c,active:true}
      }))throw new HttpError(400,'الأصناف غير متاحة في شركتك');
      return tx.team.create({data:{companyId:c,name,
        managerAssignments:{create:{managerId:req.user.id}},
        specialties:{create:specialties.map(specialty=>({specialty}))},
        products:{create:productIds.map(productId=>({productId}))}
      },include:teamRelations});
    },{isolationLevel:'Serializable'});
    res.status(201).json(team);
  });
  // Switching teams changes only this authenticated session. Every later
  // request recomputes the authorized teams from the database.
  route('post','/api/manager/active-team',async(req,res)=>{
    requireRole(req.user,['TEAM_MANAGER']);
    checkedInput(req.body,['teamId']);
    const teamId=validId(req.body?.teamId);
    if(!(req.user.managedTeamIds||[]).includes(teamId))
      throw new HttpError(403,'الفريق غير معين لهذا المدير');
    await auditWrite(req.user,'UPDATE','MANAGER_ACTIVE_TEAM',teamId,async tx=>{
      return tx.authSession.update({where:{tokenHash:req.sessionHash},
        data:{activeManagerTeamId:teamId}});
    });
    res.json({activeTeamId:teamId});
  });
  route('post','/api/teams',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    checkedInput(req.body,['name','specialties','productIds','provinceId']);
    const name=requireString(req.body?.name,'team name');
    const provinceId=req.body?.provinceId?validId(req.body.provinceId):null;
    const specialties=normalizedStringList(req.body?.specialties??[]);
    const productIds=safeList(req.body?.productIds??[]);
    const team=await auditWrite(req.user,'CREATE','TEAM',v=>v.id,async(tx)=>{
      if(productIds.length!==await tx.product.count({where:{id:{in:productIds},companyId:c,active:true}}))
        throw new HttpError(400,'المنتج غير تابع للشركة أو غير نشط');
      if(provinceId&&!await tx.province.findFirst({where:{id:provinceId,companyId:c}}))
        throw new HttpError(400,'المحافظة غير تابعة للشركة');
      return tx.team.create({data:{companyId:c,name,provinceId,
        specialties:{create:specialties.map(specialty=>({specialty}))},
        products:{create:productIds.map(productId=>({productId}))}
      },include:teamRelations});
    });
    res.status(201).json(team);
  });
  // Restore the existing legacy team edit workflow without changing memberships or visit history.
  // Omitted fields are left intact; supplied product and specialty arrays replace those sets.
  route('patch','/api/teams/:id',async(req,res)=>{
    const c=onlyCompany(req,ADMIN),id=validId(req.params.id);
    const payload=checkedPatch(req.body,['name','specialties','productIds','provinceId']);
    const updates={};
    if(payload.provinceId!==undefined)updates.provinceId=payload.provinceId?
      validId(payload.provinceId):null;
    if(payload.name!==undefined)updates.name=requireString(payload.name,'team name');
    const specialties=payload.specialties===undefined?null:normalizedStringList(payload.specialties);
    const productIds=payload.productIds===undefined?null:safeList(payload.productIds);
    if(!Object.keys(updates).length&&specialties===null&&productIds===null)
      throw new HttpError(400,'لا توجد بيانات لتعديلها');
    const team=await auditWrite(req.user,'UPDATE','TEAM',id,async(tx)=>{
      const existing=await tx.team.findFirst({where:{id,companyId:c},select:{id:true}});
      if(!existing)throw new HttpError(404,'الفريق غير موجود');
      if(updates.provinceId&&!await tx.province.findFirst({where:{id:updates.provinceId,companyId:c}}))
        throw new HttpError(400,'المحافظة غير تابعة للشركة');
      if(productIds!==null){
        if(productIds.length!==await tx.product.count({where:{id:{in:productIds},companyId:c,active:true}}))
          throw new HttpError(400,'المنتج غير تابع للشركة أو غير نشط');
      }
      await tx.team.update({where:{id},data:updates});
      if(specialties!==null){
        await tx.teamSpecialty.deleteMany({where:{teamId:id}});
        if(specialties.length)await tx.teamSpecialty.createMany({
          data:specialties.map(specialty=>({teamId:id,specialty}))
        });
      }
      if(productIds!==null){
        await tx.teamProduct.deleteMany({where:{teamId:id}});
        if(productIds.length)await tx.teamProduct.createMany({
          data:productIds.map(productId=>({teamId:id,productId}))
        });
      }
      return tx.team.findUnique({where:{id},include:teamRelations});
    },{isolationLevel:'Serializable'});
    res.json(team);
  });
  // Replace the ONE team's manager, as in mandob-v2. Never overwrite the
  // old/new manager's assignments on unrelated teams. The expected manager
  // list protects against a stale browser silently clobbering another admin.
  route('patch','/api/teams/:id/manager',async(req,res)=>{
    const c=onlyCompany(req,ADMIN),teamId=validId(req.params.id);
    checkedInput(req.body,['managerId','expectedManagerIds']);
    const managerId=validId(req.body?.managerId);
    const expectedManagerIds=safeList(req.body?.expectedManagerIds).sort();
    let result;
    try{
      result=await auditWrite(req.user,'UPDATE','TEAM_MANAGER_ASSIGNMENT',teamId,async tx=>{
        const team=await tx.team.findFirst({where:{id:teamId,companyId:c},select:{id:true}});
        if(!team)throw new HttpError(404,'الفريق غير موجود ضمن الشركة');
        const selected=await tx.user.findFirst({where:{
          id:managerId,companyId:c,role:'TEAM_MANAGER',active:true
        },select:{id:true,teamId:true}});
        if(!selected)throw new HttpError(404,'مدير الفريق غير موجود أو غير نشط');
        const existing=await tx.managerTeamAssignment.findMany({
          where:{teamId},select:{managerId:true}
        });
        const currentIds=existing.map(row=>row.managerId).sort();
        if(JSON.stringify(currentIds)!==JSON.stringify(expectedManagerIds))
          throw new HttpError(409,'تم تغيير مدير الفريق من جلسة أخرى؛ حدّث البيانات قبل الحفظ');
        for(const previousId of currentIds){
          if(previousId===managerId)continue;
          const previous=await tx.user.findFirst({where:{
            id:previousId,companyId:c,role:'TEAM_MANAGER'
          },select:{id:true,teamId:true}});
          if(!previous)
            throw new HttpError(409,'تعيين مدير قديم غير متسق مع الشركة');
          await tx.managerTeamAssignment.deleteMany({
            where:{teamId,managerId:previousId}
          });
          const remaining=await tx.managerTeamAssignment.findMany({
            where:{managerId:previousId},select:{teamId:true},
            orderBy:{teamId:'asc'}
          });
          const primary=remaining.some(row=>row.teamId===previous.teamId)?
            previous.teamId:remaining[0]?.teamId||null;
          if(primary!==previous.teamId)
            await tx.user.update({where:{id:previousId},data:{teamId:primary}});
          // Active-team selection from a removed team cannot survive a session.
          await tx.authSession.updateMany({
            where:{userId:previousId,activeManagerTeamId:teamId},
            data:{activeManagerTeamId:null}
          });
        }
        if(!currentIds.includes(managerId))
          await tx.managerTeamAssignment.create({data:{teamId,managerId}});
        const ownTeams=await tx.managerTeamAssignment.findMany({
          where:{managerId},select:{teamId:true},orderBy:{teamId:'asc'}
        });
        const newPrimary=ownTeams.some(row=>row.teamId===selected.teamId)?
          selected.teamId:teamId;
        if(newPrimary!==selected.teamId)
          await tx.user.update({where:{id:managerId},data:{teamId:newPrimary}});
        return {teamId,managerId,previousManagerIds:currentIds,
          primaryTeamId:newPrimary};
      },{isolationLevel:'Serializable',maxWait:10000,timeout:20000});
    }catch(error){
      if(error?.code==='P2034')
        throw new HttpError(409,'تزامن تغيير تعيين المدير مع طلب آخر؛ حدّث البيانات وأعد المحاولة');
      throw error;
    }
    res.json(result);
  });
  // The team manager edits instructions for their team, without changing team
  // membership or previous visits. Company admins may edit any of their teams.
  route('patch','/api/teams/:id/instructions',async(req,res)=>{
    const c=onlyCompany(req,MANAGEMENT),id=validId(req.params.id);
    checkedInput(req.body,['managerInstructions']);
    if(!Object.prototype.hasOwnProperty.call(req.body||{},'managerInstructions'))
      throw new HttpError(400,'يجب إرسال حقل تعليمات المدير');
    if(req.user.role==='TEAM_MANAGER'&&id!==req.user.teamId)
      throw new HttpError(403,'يمكنك تعديل تعليمات فريقك فقط');
    const value=req.body.managerInstructions;
    if(value!==null&&(typeof value!=='string'||value.length>1000))
      throw new HttpError(400,'تعليمات المدير طويلة جداً');
    const team=await auditWrite(req.user,'UPDATE','TEAM_INSTRUCTIONS',id,async(tx)=>{
      const exists=await tx.team.findFirst({where:{id,companyId:c},select:{id:true}});
      if(!exists)throw new HttpError(404,'الفريق غير موجود');
      return tx.team.update({where:{id},data:{managerInstructions:value?.trim()||null},
        select:{id:true,managerInstructions:true}});
    });
    res.json(team);
  });
}
module.exports={registerTeamRoutes};
