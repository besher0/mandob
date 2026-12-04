'use strict';
const {prisma,companyId}=require('../auth');
const {requireCompany}=require('../route-helpers');
const {optionalPage}=require('../route-policy');

function registerProductDirectory(route){
  route('get','/api/products',async(req,res)=>{
    const c=requireCompany(req);
    res.json(await prisma.product.findMany({where:{companyId:c},
      orderBy:[{name:'asc'},{id:'asc'}],...optionalPage(req.query)}));
  });
}
module.exports={registerProductDirectory};
