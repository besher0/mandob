'use strict';
const {Prisma}=require('@prisma/client');
const {visitHistorySelect,listVisit}=require('./visit-service');

const {rep,targets,products,...visitScalars}=visitHistorySelect;

// Preserve the exact existing Prisma scope and paging filters in the first
// query. Fetch only the authorized page's relations in one parameterized SQL
// query, rather than separate queries for reps, targets and each target type.
// No cross-request cache; a new request always reads the database.
async function readVisitHistory(prisma,{where,orderBy,skip,take}){
  if(typeof where?.companyId!=='string'||!where.companyId)
    throw new TypeError('Visit history requires a company scope');
  if(!Number.isInteger(take)||take<1||take>200)
    throw new RangeError('Visit history page size must be 1..200');
  const visits=await prisma.visit.findMany({where,orderBy,skip,take,select:visitScalars});
  if(!visits.length)return [];
  const details=await prisma.$queryRaw(Prisma.sql`
    SELECT v.id,
      jsonb_build_object('name',r.name) AS rep,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'doctorId',t."doctorId",'pharmacyId',t."pharmacyId",
          'hospitalId',t."hospitalId",'areaIdAtVisit',t."areaIdAtVisit",
          'sampleQuantities',t."sampleQuantities",
          'doctor',CASE WHEN d.id IS NOT NULL THEN jsonb_build_object('name',d.name) ELSE NULL END,
          'pharmacy',CASE WHEN ph.id IS NOT NULL THEN jsonb_build_object('name',ph.name) ELSE NULL END,
          'hospital',CASE WHEN h.id IS NOT NULL THEN jsonb_build_object('name',h.name) ELSE NULL END,
          'areaAtVisit',CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('name',a.name) ELSE NULL END
        ) ORDER BY t.id)
        FROM "VisitTarget" t
        LEFT JOIN "Doctor" d ON d.id=t."doctorId" AND d."companyId"=v."companyId"
        LEFT JOIN "Pharmacy" ph ON ph.id=t."pharmacyId" AND ph."companyId"=v."companyId"
        LEFT JOIN "Hospital" h ON h.id=t."hospitalId" AND h."companyId"=v."companyId"
        LEFT JOIN "Area" a ON a.id=t."areaIdAtVisit" AND a."companyId"=v."companyId"
        WHERE t."visitId"=v.id
      ),'[]'::jsonb) AS targets,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'productId',vp."productId",'quantity',vp.quantity,
          'product',CASE WHEN p.id IS NOT NULL THEN jsonb_build_object('name',p.name) ELSE NULL END
        ) ORDER BY vp."productId")
        FROM "VisitProduct" vp
        LEFT JOIN "Product" p ON p.id=vp."productId" AND p."companyId"=v."companyId"
        WHERE vp."visitId"=v.id
      ),'[]'::jsonb) AS products
    FROM "Visit" v
    JOIN "User" r ON r.id=v."repId" AND r."companyId"=v."companyId"
    WHERE v."companyId"=${where.companyId}
      AND v.id IN (${Prisma.join(visits.map(v=>v.id))})
  `);
  const byId=new Map(details.map(row=>[row.id,row]));
  // Preserve page order. A visit removed between reads is not resurrected.
  return visits.filter(v=>byId.has(v.id)).map(v=>listVisit({...v,...byId.get(v.id)}));
}
module.exports={readVisitHistory};
