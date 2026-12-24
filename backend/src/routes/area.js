'use strict';
const {prisma,HttpError,companyId,requireString,requireRole}=require('../auth');
const {validId,requireCompany}=require('../route-helpers');
const {teamRepCriteria}=require('../medical-scope');
const {checkedPatch,checkedInput}=require('../request-validation');
const {ADMIN,MANAGEMENT,optionalPage,grade,onlyCompany,auditWrite}=require('../route-policy');

function registerAreaRoutes(route){
  route('get','/api/provinces',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    const rows=await prisma.province.findMany({where:{companyId:c},
      include:{_count:{select:{areas:true}}},
      orderBy:[{name:'asc'},{id:'asc'}]});
    res.json(rows);
  });
  route('post','/api/provinces',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    checkedInput(req.body,['name']);
    const name=requireString(req.body?.name,'اسم المحافظة',120).trim();
    const existing=await prisma.province.findUnique({
      where:{companyId_name:{companyId:c,name}},select:{id:true}});
    if(existing)throw new HttpError(409,'المحافظة موجودة بالفعل');
    const province=await auditWrite(req.user,'CREATE','PROVINCE',v=>v.id,
      tx=>tx.province.create({data:{companyId:c,name}}));
    res.status(201).json(province);
  });
  route('get','/api/areas',async(req,res)=>{
    const c=requireCompany(req);
    const where=req.user.role==='REP'?{companyId:c,repAreas:{some:{repId:req.user.id}}}:
      req.user.role==='TEAM_MANAGER'?{companyId:c,repAreas:{some:{rep:teamRepCriteria(req.user)}}}:{companyId:c};
    // Company directory team filter is based on current representative area
    // assignments, never on a team's historical visits or another tenant.
    if(req.query?.teamId!==undefined){
      requireRole(req.user,ADMIN);
      where.repAreas={some:{rep:{companyId:c,role:'REP',teamId:validId(req.query.teamId)}}};
    }
    const areas=await prisma.area.findMany({where,include:{province:{select:{id:true,name:true}},group:{select:{id:true,name:true,sortOrder:true}}},
      orderBy:[{name:'asc'},{id:'asc'}],...optionalPage(req.query)});
    res.json(areas);
  });
  route('post','/api/areas',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    checkedInput(req.body,['name','city','provinceId','groupId']);
    const provinceId=req.body?.provinceId?validId(req.body.provinceId):null;
    const groupId=req.body?.groupId===undefined||req.body?.groupId===null||req.body?.groupId===''?
      null:validId(req.body.groupId);
    const area=await auditWrite(req.user,'CREATE','AREA',v=>v.id,async tx=>{
      const group=groupId?await tx.areaGroup.findFirst({
        where:{id:groupId,companyId:c},select:{provinceId:true}}):null;
      if(groupId&&!group)throw new HttpError(400,'مجموعة المنطقة غير تابعة للشركة');
      const city=typeof req.body?.city==='string'?req.body.city.trim():null;
      const province=provinceId?await tx.province.findFirst({where:{id:provinceId,companyId:c}}):
        city?await tx.province.upsert({
          where:{companyId_name:{companyId:c,name:city}},
          create:{companyId:c,name:city},update:{}}):null;
      if(provinceId&&!province)throw new HttpError(400,'المحافظة غير تابعة للشركة');
      if(provinceId&&city&&city!==province.name)
        throw new HttpError(400,'اسم المحافظة لا يطابق المحافظة المختارة');
      if(group?.provinceId&&group.provinceId!==province?.id)
        throw new HttpError(400,'مجموعة المناطق مرتبطة بمحافظة أخرى');
      return tx.area.create({data:{companyId:c,name:requireString(req.body?.name,'area'),
        city:province?.name||city,provinceId:province?.id||null,groupId}});
    });
    res.status(201).json(area);
  });
  route('patch','/api/areas/:id',async(req,res)=>{
    const c=onlyCompany(req,ADMIN),id=validId(req.params.id);
    const p=checkedPatch(req.body,['name','city','provinceId','groupId']);
    const data={};
    if(p.name!==undefined)data.name=requireString(p.name,'area name');
    if(p.city!==undefined){
      data.city=p.city===null||p.city===''?null:requireString(p.city,'city',120);
    }
    if(p.groupId!==undefined)
      data.groupId=p.groupId===null||p.groupId===''?null:validId(p.groupId);
    if(p.provinceId!==undefined)data.provinceId=
      p.provinceId===null||p.provinceId===''?null:validId(p.provinceId);
    if(!Object.keys(data).length)throw new HttpError(400,'لا توجد بيانات لتعديلها');
    const area=await auditWrite(req.user,'UPDATE','AREA',id,async tx=>{
      const exists=await tx.area.findFirst({where:{id,companyId:c},
        select:{id:true,provinceId:true,groupId:true}});
      if(!exists)throw new HttpError(404,'المنطقة غير موجودة');
      const finalGroupId=data.groupId!==undefined?data.groupId:exists.groupId;
      const group=finalGroupId?await tx.areaGroup.findFirst({
        where:{id:finalGroupId,companyId:c},select:{provinceId:true}}):null;
      if(finalGroupId&&!group)throw new HttpError(400,'مجموعة المنطقة غير تابعة للشركة');
      if(data.provinceId!==undefined){
        const province=data.provinceId?await tx.province.findFirst({
          where:{id:data.provinceId,companyId:c}}):null;
        if(data.provinceId&&!province)throw new HttpError(400,'المحافظة غير تابعة للشركة');
        data.city=province?.name||null;
      }else if(data.city!==undefined){
        const province=data.city?await tx.province.upsert({
          where:{companyId_name:{companyId:c,name:data.city}},
          create:{companyId:c,name:data.city},update:{}}):null;
        data.provinceId=province?.id||null;
      }
      if(group?.provinceId&&group.provinceId!==(data.provinceId!==undefined?
        data.provinceId:exists.provinceId))
        throw new HttpError(400,'مجموعة المناطق مرتبطة بمحافظة أخرى');
      return tx.area.update({where:{id},data});
    },{isolationLevel:'Serializable'});
    res.json(area);
  });
  route('get','/api/areas/:id/details',async(req,res)=>{
    const c=onlyCompany(req,MANAGEMENT),id=validId(req.params.id);
    const areaWhere={id,companyId:c};
    if(req.user.role==='TEAM_MANAGER')
      areaWhere.repAreas={some:{rep:teamRepCriteria(req.user)}};
    const area=await prisma.area.findFirst({
      where:areaWhere,include:{group:{select:{id:true,name:true}}}
    });
    if(!area)throw new HttpError(404,'المنطقة غير موجودة');
    const assigned={companyId:c,role:'REP',repAreas:{some:{areaId:id}}};
    if(req.user.role==='TEAM_MANAGER')assigned.teamId=teamRepCriteria(req.user).teamId;
    // Archived medical entities are visible here only to the company admin,
    // consistently with the main medical lists and the documented role matrix.
    const medicalVisibility=req.user.role==='TEAM_MANAGER'?{active:true}:{};
    const [reps,doctors,pharmacies,hospitals]=await Promise.all([
      prisma.user.findMany({where:assigned,
        select:{id:true,name:true,username:true,teamId:true,team:{select:{name:true}}},
        orderBy:{name:'asc'},take:501}),
      prisma.doctor.findMany({where:{companyId:c,...medicalVisibility,OR:[
        {areaId:id},{doctorAreas:{some:{areaId:id}}}]},
        select:{id:true,name:true,specialty:true,grade:true,active:true},
        orderBy:{name:'asc'},take:501}),
      prisma.pharmacy.findMany({where:{companyId:c,areaId:id,...medicalVisibility},
        select:{id:true,name:true,target:true,grade:true,active:true},
        orderBy:{name:'asc'},take:501}),
      prisma.hospital.findMany({where:{companyId:c,areaId:id,...medicalVisibility},
        select:{id:true,name:true,category:true,specialty:true,target:true,active:true},
        orderBy:{name:'asc'},take:501})
    ]);
    if([reps,doctors,pharmacies,hospitals].some(rows=>rows.length>500))
      throw new HttpError(413,'بيانات المنطقة كبيرة، يلزم تقسيم القائمة');
    res.json({area,reps,doctors,pharmacies,hospitals,
      totals:{reps:reps.length,doctors:doctors.length,
        pharmacies:pharmacies.length,hospitals:hospitals.length}});
  });

}
module.exports={registerAreaRoutes};
