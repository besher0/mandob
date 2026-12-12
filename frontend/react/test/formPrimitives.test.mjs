import {readAppSource} from '../test-support/sourceInventory.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('common form primitives are imported from the typed shared component module',()=>{
  const app=readAppSource();
  const components=readFileSync(new URL('../src/components/FormPrimitives.tsx',import.meta.url),'utf8');
  assert.match(app,/from '\.\.\/\.\.\/components\/FormPrimitives'/);
  for(const name of ['Section','Notice','Empty','Submit','TextInput','SpecialtyInput','SpecialtyMultiPicker','SelectInput','Form']){
    assert.ok(components.includes('export function '+name+'('));
    assert.ok(!app.includes('function '+name+'('));
  }
  assert.doesNotMatch(components,/:\s*any\b|:\s*Any\b/);
  assert.match(components,/role=\{kind==='error'\?'alert':'status'\}/);
  assert.match(components,/await onSave\(new FormData\(form\)\)/);
  assert.match(components,/finally\{setBusy\(false\);\}/);
});
