import {readAppSource} from '../test-support/sourceInventory.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('doctor Excel import is extracted without changing preview/commit API paths or decision types',()=>{
  const app=readAppSource();
  const source=readFileSync(new URL('../src/features/doctors/DoctorExcelImport.tsx',import.meta.url),'utf8');
  assert.match(app,/import \{DoctorExcelImport\} from '\.\.\/doctors\/DoctorExcelImport'/);
  assert.doesNotMatch(app,/function DoctorExcelImport\(/);
  assert.match(source,/requestJson\('\/api\/doctors\/import\/preview'/);
  assert.match(source,/requestJson\('\/api\/doctors\/import\/commit'/);
  assert.match(source,/JSON\.stringify\(\{clientImportId,rows\}\)/);
  assert.match(source,/action:'create'\|'same'\|'different'\|'skip'/);
  assert.doesNotMatch(source,/:\s*(?:Any|any)\b/);
});
