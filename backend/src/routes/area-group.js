'use strict';
const {prisma,HttpError,companyId,requireString}=require('../auth');
const {validId}=require('../route-helpers');
const {teamRepCriteria}=require('../medical-scope');
const {checkedInput}=require('../request-validation');
const {ADMIN,MANAGEMENT,onlyCompany,auditWrite}=require('../route-policy');

function registerAreaGroupRoutes(route){
  route('get','/api/area-groups',async(req,res)=>{
    const c=onlyCompany(req,MANAGEMENT);
    // A team manager must not see unrelated area groups or their full tenant counts.
    const teamAreas={repAreas:{some:{rep:teamRepCriteria(req.user)}}};
    const isManager=req.user.role==='TEAM_MANAGER';
    const groups=await prisma.areaGroup.findMany({
      where:{companyId:c,...(isManager?{areas:{some:teamAreas}}:{})},
      include:{_count:{select:{areas:isManager?{where:teamAreas}:true}}},
      orderBy:[{sortOrder:'asc'},{name:'asc'}]
    });
    res.json(groups);
  });
  route('post','/api/area-groups',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    checkedInput(req.body,['name','provinceId']);
    const name=requireString(req.body?.name,'group name',120);
    const provinceId=req.body?.provinceId?validId(req.body.provinceId):null;
    const group=await auditWrite(req.user,'CREATE','AREA_GROUP',v=>v.id,async tx=>{
      if(provinceId&&!await tx.province.findFirst({where:{id:provinceId,companyId:c}}))
        throw new HttpError(400,'المحافظة غير تابعة للشركة');
      const last=await tx.areaGroup.findFirst({
        where:{companyId:c},orderBy:{sortOrder:'desc'},select:{sortOrder:true}
      });
      return tx.areaGroup.create({data:{companyId:c,name,provinceId,
        sortOrder:(last?.sortOrder||0)+1}});
    });
    res.status(201).json(group);
  });
}
module.exports={registerAreaGroupRoutes};
