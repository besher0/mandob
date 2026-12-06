-- Preserve legacy tour-level samples without inventing recipient allocations.
ALTER TABLE "VisitTarget" ADD COLUMN "sampleQuantities" JSONB;
ALTER TABLE "VisitTarget" ADD CONSTRAINT "VisitTarget_sampleQuantities_array"
CHECK ("sampleQuantities" IS NULL OR jsonb_typeof("sampleQuantities") = 'array');
