'use strict';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX=1000000;
// The target list must be exhaustive. Empty arrays explicitly mean no samples.
// Return a canonical allocation and derive the ONLY stock debit from its totals.
function parseTargetSamples(targetIds,raw){
  if(!Array.isArray(raw)||raw.length!==targetIds.length)return null;
  const allowed=new Set(targetIds),byTarget=new Map(),totals=new Map();
  for(const entry of raw){
    if(!entry||!allowed.has(entry.targetId)||byTarget.has(entry.targetId)||
      !Array.isArray(entry.products)||entry.products.length>100)return null;
    const seen=new Set(),items=[];
    for(const item of entry.products){
      if(!item||typeof item.productId!=='string'||!UUID.test(item.productId)||
        seen.has(item.productId)||!Number.isInteger(item.quantity)||item.quantity<1||
        item.quantity>MAX)return null;
      seen.add(item.productId);
      const quantity=(totals.get(item.productId)||0)+item.quantity;
      if(quantity>MAX)return null;
      totals.set(item.productId,quantity);
      if(totals.size>100)return null;
      items.push({productId:item.productId,quantity:item.quantity});
    }
    byTarget.set(entry.targetId,items.sort((a,b)=>a.productId.localeCompare(b.productId)));
  }
  return {byTarget,products:[...totals].sort(([a],[b])=>a.localeCompare(b))
    .map(([productId,quantity])=>({productId,quantity}))};
}
module.exports={parseTargetSamples};
