'use strict';
const {HttpError}=require('../auth');
const {medicalDirectoryExport}=require('../report-service');
const {withSpreadsheetWork}=require('../spreadsheet-limiter');
const {ADMIN,onlyCompany}=require('../route-policy');

function registerMedicalExportRoutes(route){
  route('get','/api/reports/medical.xlsx',async(req,res)=>{
    const c=onlyCompany(req,ADMIN);
    const kind=req.query?.kind;
    if(!['doctors','pharmacies','hospitals'].includes(kind))
      throw new HttpError(400,'نوع السجل غير صالح');
    const archived=req.query?.includeArchived;
    if(archived!==undefined&&archived!=='true'&&archived!=='false')
      throw new HttpError(400,'قيمة الأرشفة غير صالحة');
    const workbook=await withSpreadsheetWork(()=>medicalDirectoryExport(c,kind,archived==='true'));
    res.setHeader('Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition','attachment; filename="mandob-'+kind+'.xlsx"');
    res.send(Buffer.from(workbook));
  });
}
module.exports={registerMedicalExportRoutes};
