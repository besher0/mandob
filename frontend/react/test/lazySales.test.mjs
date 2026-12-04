import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('sales workspace is lazy-loaded only through a suspense boundary',()=>{
  const app=readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(app,/import\s+CompanySalesPage\s+from/);
  assert.match(app,/React\.lazy\(\(\)=>import\('\.\/CompanySalesPage'\)\)/);
  assert.match(app,/<React\.Suspense[^>]*fallback=/);
  assert.match(app,/<LazyCompanySalesPage \{\.\.\.props\}\/>/);
});
