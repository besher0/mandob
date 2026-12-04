'use strict';
const {HttpError,companyId,requireString}=require('../auth');
const {validId}=require('../route-helpers');
const {checkedPatch,checkedInput}=require('../request-validation');
const {ADMIN,onlyCompany,auditWrite,normalizedStringList}=require('../route-policy');

function registerProductManagementRoutes(route){
  route('post','/api/products',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    checkedInput(req.body,['name','activeIngredient','priority','targetSpecialties']);
    const priorities=['PRIMARY','SECONDARY','SUPPORT'];
    if(req.body?.priority!==undefined&&!priorities.includes(req.body.priority))
      throw new HttpError(400,'أولوية الصنف غير صالحة');
    const targetSpecialties=normalizedStringList(req.body?.targetSpecialties??[]);
    const p=await auditWrite(req.user,'CREATE','PRODUCT',v=>v.id,tx=>tx.product.create({
      data:{companyId:c,name:requireString(req.body?.name,'name'),
        activeIngredient:typeof req.body?.activeIngredient==='string'?req.body.activeIngredient.trim():null,
        priority:req.body?.priority||'SUPPORT',targetSpecialties}
    }));
    res.status(201).json(p);
  });
  route('patch','/api/products/:id',async(req,res)=>{
    const c=onlyCompany(req,ADMIN),id=validId(req.params.id);
    const p=checkedPatch(req.body,[
      'name','activeIngredient','active','priority','targetSpecialties']);
    const changes={};
    if(p.name!==undefined)changes.name=requireString(p.name,'اسم الصنف',120);
    if(p.activeIngredient!==undefined){
      if(p.activeIngredient!==null&&typeof p.activeIngredient!=='string')
        throw new HttpError(400,'المادة الفعالة غير صالحة');
      changes.activeIngredient=p.activeIngredient?.trim()||null;
    }
    if(p.active!==undefined){
      if(typeof p.active!=='boolean')throw new HttpError(400,'حالة الصنف غير صالحة');
      changes.active=p.active;
    }
    if(p.priority!==undefined){
      if(!['PRIMARY','SECONDARY','SUPPORT'].includes(p.priority))
        throw new HttpError(400,'أولوية الصنف غير صالحة');
      changes.priority=p.priority;
    }
    if(p.targetSpecialties!==undefined)
      changes.targetSpecialties=normalizedStringList(p.targetSpecialties);
    if(!Object.keys(changes).length)throw new HttpError(400,'لا توجد تغييرات');
    const updated=await auditWrite(req.user,'UPDATE','PRODUCT',id,async(tx)=>{
      const exists=await tx.product.findFirst({where:{id,companyId:c},select:{id:true}});
      if(!exists)throw new HttpError(404,'الصنف غير موجود');
      return tx.product.update({where:{id},data:changes});
    });
    res.json(updated);
  });
}
module.exports={registerProductManagementRoutes};
