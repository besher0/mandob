import {readAppSource} from '../test-support/sourceInventory.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('sales workspace is lazy-loaded only through a suspense boundary',()=>{
  const app=readAppSource();
  assert.doesNotMatch(app,/import\s+CompanySalesPage\s+from/);
  assert.match(app,/React\.lazy\(\(\)=>import\('\.\.\/CompanySalesPage'\)\)/);
  assert.match(app,/<React\.Suspense[^>]*fallback=/);
  assert.match(app,/<LazyCompanySalesPage \{\.\.\.props\}\/>/);
  assert.doesNotMatch(app,/import\s+SalesManagerPage\s+from/);
  assert.doesNotMatch(app,/import[^\n]*from '\.\.\/SalesManagerPage'/);
  assert.match(app,/React\.lazy\(\(\)=>import\('\.\.\/SalesManagerPage'\)\)/);
  assert.match(app,/<LazySalesManagerPage \{\.\.\.props\}\/>/);
});
