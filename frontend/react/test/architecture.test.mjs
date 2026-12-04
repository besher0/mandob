import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

test('App stays a small composition root and extracted features never import it',()=>{
  const root=fileURLToPath(new URL('../src/',import.meta.url));
  const app=readFileSync(path.join(root,'App.tsx'),'utf8');
  assert.ok(app.split('\n').length<=150,'Keep page implementations outside App');
  assert.match(app,/import \{AuthenticatedRoutes\}/);
  const files=readdirSync(path.join(root,'features'),{recursive:true})
    .filter(file=>/\.tsx?$/.test(file));
  assert.ok(files.length>30,'Feature modules must remain separated');
  for(const file of files){
    const source=readFileSync(path.join(root,'features',file),'utf8');
    assert.doesNotMatch(source,/from\s+['"][^'"]*\/App(?:\.tsx?)?['"]/,
      file+' imports the composition root');
  }
});
