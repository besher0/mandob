'use strict';
const { HttpError, asDate } = require('./auth');

function sameVisit(existing, requested) {
  if (!existing || !requested || !Array.isArray(requested.targetIds)) return false;
  const loc = requested.location || {};
  const expected = existing.targets.map(t => t.doctorId || t.pharmacyId || t.hospitalId).sort();
  const incoming = [...new Set(requested.targetIds)].sort();
  const captured = new Date(loc.capturedAt);
  const persisted = new Date(existing.locationCapturedAt);
  // Notes are part of the immutable idempotent payload. An omitted note is
  // equivalent to an empty note, including for rounds created before notes existed.
  if((existing.note||null)!==(typeof requested.note==='string'?
    requested.note.trim()||null:null))return false;
  // Area attribution is part of retry identity when the client supplies it.
  // Existing legacy payloads with no map preserve their previous retry semantics.
  if(requested.areaByTarget!==undefined &&
     existing.targets.some(t=>requested.areaByTarget?.[t.doctorId||t.pharmacyId||t.hospitalId]!==t.areaIdAtVisit))
    return false;
  // A retry must match the allocation, not merely the same grand total.
  const hasAllocation=existing.targets.some(t=>Array.isArray(t.sampleQuantities));
  if(hasAllocation||requested.targetSamples!==undefined){
    if(!hasAllocation||!Array.isArray(requested.targetSamples)||
      requested.targetSamples.length!==existing.targets.length)return false;
    const normalize=items=>JSON.stringify(items.map(item=>[item.productId,item.quantity])
      .sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
    if(existing.targets.some(t=>{
      const row=requested.targetSamples.find(item=>item.targetId===(t.doctorId||t.pharmacyId||t.hospitalId));
      return !Array.isArray(t.sampleQuantities)||!row||!Array.isArray(row.products)||
        normalize(t.sampleQuantities)!==normalize(row.products);
    }))return false;
  }
  if(requested.products!==undefined){
    const saved=(existing.products||[]).map(link=>[link.productId,link.quantity])
      .sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
    const incoming=(requested.products||[]).map(item=>[item.productId,item.quantity])
      .sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
    if(saved.length!==incoming.length||
      saved.some((row,i)=>row[0]!==incoming[i]?.[0]||row[1]!==incoming[i]?.[1]))return false;
  }
  return existing.type === requested.type &&
    existing.visitDate.toISOString().slice(0,10) === requested.visitDate &&
    expected.length === incoming.length && expected.every((id,i) => id === incoming[i]) &&
    Number(loc.latitude) === existing.latitude &&
    Number(loc.longitude) === existing.longitude &&
    Number(loc.accuracy) === existing.locationAccuracy &&
    Number.isFinite(captured.getTime()) && captured.getTime() === persisted.getTime();
}

function workingDaysWithin(fromDate, toDate, workingDays) {
  const start = asDate(fromDate), end = asDate(toDate);
  if(end < start) throw new HttpError(400,'تاريخ انتهاء الإجازة قبل بدايتها');
  const duration = Math.round((end.getTime()-start.getTime())/86400000)+1;
  if(duration > 366) throw new HttpError(400,'الإجازة تتجاوز الحد المسموح (366 يوم)');
  if(!Array.isArray(workingDays) || !workingDays.length ||
     workingDays.some(d => !Number.isInteger(d) || d<0 || d>6)) {
    throw new HttpError(400,'أيام العمل غير مهيأة');
  }
  const days = new Set(workingDays), perYear = new Map();
  for(let time=start.getTime(); time<=end.getTime(); time+=86400000){
    const day = new Date(time);
    if(days.has(day.getUTCDay())){
      const year=day.getUTCFullYear();
      perYear.set(year,(perYear.get(year)||0)+1);
    }
  }
  return perYear;
}

function remainingDays(approvedLeaves, request, workingDays, annualLimit) {
  if(!Number.isInteger(annualLimit)||annualLimit<0)throw new HttpError(400,'رصيد الإجازات غير صحيح');
  const used = new Map();
  for(const leave of approvedLeaves){
    for(const [year,num] of workingDaysWithin(leave.fromDate.toISOString().slice(0,10),
      leave.toDate.toISOString().slice(0,10),workingDays)){
      used.set(year,(used.get(year)||0)+num);
    }
  }
  for(const [year,num] of workingDaysWithin(request.fromDate.toISOString().slice(0,10),
    request.toDate.toISOString().slice(0,10),workingDays)){
    if((used.get(year)||0)+num>annualLimit)return false;
  }
  return true;
}

module.exports={sameVisit,workingDaysWithin,remainingDays};
