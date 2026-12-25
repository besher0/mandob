'use strict';
const {prisma,HttpError,companyId,asDate,requireString} = require('./auth');
const {workingDaysWithin,remainingDays} = require('./domain');

function canReviewLeave(manager,rep) {
  if (!manager || !rep || rep.role !== 'REP' || rep.companyId !== manager.companyId) return false;
  if(manager.role==='COMPANY_ADMIN')return true;
  return manager.role==='TEAM_MANAGER' && Boolean(manager.teamId) && rep.teamId===manager.teamId;
}
function activeOverlap(repId,fromDate,toDate,excludeId){
  return {repId,status:{in:['PENDING','APPROVED']},fromDate:{lte:toDate},toDate:{gte:fromDate},
    ...(excludeId?{id:{not:excludeId}}:{})};
}
function checkRange(fromDate,toDate){
  if(toDate<fromDate)throw new HttpError(400,'تاريخ انتهاء الإجازة قبل بدايتها');
  if((toDate-fromDate)/86400000>365)throw new HttpError(400,'الإجازة تتجاوز سنة كاملة');
}
function handleConcurrency(err){
  if(err.code==='P2034')throw new HttpError(409,'حصل تعارض أثناء معالجة الإجازة، أعد المحاولة');
  throw err;
}
// Small, private files live in PostgreSQL and are never included in list APIs.
const MAX_LEAVE_FILE_BYTES=2*1024*1024;
function validateLeaveAttachment(value){
  if(value===undefined||value===null)return null;
  if(!value||typeof value!=='object'||Array.isArray(value)||
     Object.keys(value).some(key=>!['fileName','mimeType','base64'].includes(key)))
    throw new HttpError(400,'بيانات المرفق غير صحيحة');
  const fileName=requireString(value.fileName,'اسم المرفق',120);
  if(/[\\/\x00-\x1f\x7f]/.test(fileName)||fileName==='.'||fileName==='..')
    throw new HttpError(400,'اسم المرفق غير صالح');
  const mimeType=value.mimeType;
  const allowed={'application/pdf':/\.pdf$/i,'image/png':/\.png$/i,
    'image/jpeg':/\.(jpe?g)$/i};
  if(!Object.prototype.hasOwnProperty.call(allowed,mimeType)||
      !allowed[mimeType].test(fileName))
    throw new HttpError(400,'المرفق يجب أن يكون PDF أو JPG أو PNG');
  if(typeof value.base64!=='string'||value.base64.length>Math.ceil(MAX_LEAVE_FILE_BYTES*4/3)+8||
     value.base64.length===0||value.base64.length%4!==0||
     !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.base64))
    throw new HttpError(400,'ترميز المرفق غير صالح أو الملف كبير');
  const data=Buffer.from(value.base64,'base64');
  if(data.length===0||data.length>MAX_LEAVE_FILE_BYTES||
     data.toString('base64')!==value.base64)
    throw new HttpError(400,'الملف كبير أو غير صالح');
  const valid=mimeType==='application/pdf'?
    data.subarray(0,5).toString('ascii')==='%PDF-':
    mimeType==='image/png'?data.subarray(0,8).equals(
      Buffer.from([137,80,78,71,13,10,26,10])):
      data.length>=4&&data[0]===255&&data[1]===216&&data[2]===255;
  if(!valid)throw new HttpError(400,'محتوى الملف لا يطابق نوع المرفق');
  return {fileName,mimeType,byteLength:data.length,data};
}

async function submitLeave(user,payload){
  if(user.role!=='REP')throw new HttpError(403,'خاص بالمندوبين');
  const c=companyId(user);
  const type=requireString(payload?.type,'type',60);
  const fromDate=asDate(payload?.fromDate),toDate=asDate(payload?.toDate);
  checkRange(fromDate,toDate);
  const reason=payload?.reason;
  const attachment=validateLeaveAttachment(payload?.attachment);
  if(reason!==undefined && reason!==null && (typeof reason!=='string'||reason.length>1000))
    throw new HttpError(400,'السبب طويل جداً');
  try{
    return await prisma.$transaction(async(tx)=>{
      const conflict=await tx.leaveRequest.findFirst({where:activeOverlap(user.id,fromDate,toDate),select:{id:true}});
      if(conflict)throw new HttpError(409,'يوجد طلب إجازة متداخل مع هذه الفترة');
      const settings=await tx.companySettings.findUnique({where:{companyId:c}});
      const workingDays=settings?.workingDays||[0,1,2,3,4,6];
      if(workingDaysWithin(payload.fromDate,payload.toDate,workingDays).size===0)
        throw new HttpError(400,'إجازة بدون أيام عمل');
      if(type==='سنوية'){
        const existing=await tx.leaveRequest.findMany({where:{repId:user.id,type:'سنوية',status:'APPROVED'}});
        const current=await tx.user.findUnique({where:{id:user.id},select:{annualLeaveBalance:true}});
        if(!remainingDays(existing,{fromDate,toDate},workingDays,current.annualLeaveBalance))
          throw new HttpError(409,'الرصيد السنوي غير كافٍ');
      }
      const leave=await tx.leaveRequest.create({data:{repId:user.id,companyId:c,type,fromDate,toDate,reason:reason||null,
        ...(attachment?{attachment:{create:attachment}}:{})}});
      await tx.auditLog.create({data:{companyId:c,actorId:user.id,action:'REQUEST',entity:'LEAVE',entityId:leave.id}});
      return leave;
    },{isolationLevel:'Serializable'});
  }catch(err){handleConcurrency(err);}
}
async function reviewLeave(user,id,status){
  if(!['TEAM_MANAGER','COMPANY_ADMIN'].includes(user.role))throw new HttpError(403,'ليس لديك صلاحية');
  if(!['APPROVED','REJECTED'].includes(status))throw new HttpError(400,'الحالة غير صحيحة');
  try{
    return await prisma.$transaction(async(tx)=>{
      const leave=await tx.leaveRequest.findFirst({where:{id,companyId:companyId(user)},include:{rep:true}});
      if(!leave||!canReviewLeave(user,leave.rep))throw new HttpError(404,'الطلب غير موجود');
      if(leave.status!=='PENDING'&&user.role!=='COMPANY_ADMIN')throw new HttpError(409,'تمت مراجعة الطلب سابقاً');
      if(leave.status===status)throw new HttpError(409,'تمت مراجعة الطلب سابقاً');
      if(status==='APPROVED'){
        const conflict=await tx.leaveRequest.findFirst({where:activeOverlap(leave.repId,leave.fromDate,leave.toDate,id),select:{id:true}});
        if(conflict)throw new HttpError(409,'يوجد طلب إجازة متداخل مع هذه الفترة');
      }
      if(status==='APPROVED' && leave.type==='سنوية'){
        const settings=await tx.companySettings.findUnique({where:{companyId:user.companyId}});
        const workingDays=settings?.workingDays||[0,1,2,3,4,6];
        const approved=await tx.leaveRequest.findMany({where:{repId:leave.repId,type:'سنوية',status:'APPROVED',id:{not:id}}});
        if(!remainingDays(approved,leave,workingDays,leave.rep.annualLeaveBalance))
          throw new HttpError(409,'الرصيد السنوي غير كافٍ لاعتماد الإجازة');
      }
      const result=await tx.leaveRequest.updateMany({where:{id,status:leave.status,companyId:user.companyId},
        data:{status,reviewedById:user.id,reviewedAt:new Date()}});
      if(result.count!==1)throw new HttpError(409,'تمت مراجعة الطلب سابقاً');
      await tx.auditLog.create({data:{companyId:user.companyId,actorId:user.id,action:'REVIEW',entity:'LEAVE',entityId:id}});
      return {id,status};
    },{isolationLevel:'Serializable'});
  }catch(err){handleConcurrency(err);}
}
module.exports={canReviewLeave,submitLeave,reviewLeave,validateLeaveAttachment,MAX_LEAVE_FILE_BYTES};
