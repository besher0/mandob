'use strict';
const {HttpError,companyId}=require('./auth');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validId(value) { if(typeof value!=='string'||!UUID.test(value))throw new HttpError(400,'معرّف غير صالح');return value; }
function formatDate(date){return date instanceof Date?date.toISOString().slice(0,10):date;}
function requireCompany(req) {
  if(req.user.role==='SUPER_ADMIN')throw new HttpError(403,'اختر شركة من إدارة الشركات');
  return companyId(req.user);
}
module.exports={UUID,validId,formatDate,requireCompany};
