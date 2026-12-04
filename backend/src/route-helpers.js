'use strict';
const {HttpError}=require('./auth');
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validId(value) { if(typeof value!=='string'||!UUID.test(value))throw new HttpError(400,'معرّف غير صالح');return value; }
function formatDate(date){return date instanceof Date?date.toISOString().slice(0,10):date;}
module.exports={UUID,validId,formatDate};
