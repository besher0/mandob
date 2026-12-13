import fs from 'node:fs';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {fileURLToPath,pathToFileURL} from 'node:url';

// Include all statically reachable chunks and CSS, not just the entry file.
// Dynamic chunks are deliberately excluded because they load on route demand.
export function initialFiles(manifest){
  const entries=Object.keys(manifest).filter(key=>manifest[key].isEntry);
  if(!entries.length)throw Error('Build manifest has no entry');
  const visited=new Set(),files=new Set();
  function visit(key){
    if(visited.has(key))return;
    const item=manifest[key];
    if(!item||typeof item.file!=='string')throw Error('Missing manifest entry: '+key);
    visited.add(key);
    files.add(item.file);
    for(const css of item.css||[])files.add(css);
    for(const imported of item.imports||[])visit(imported);
  }
  entries.forEach(visit);
  return [...files].sort();
}
export const budgets={jsBytes:400000,jsGzipBytes:115000,cssBytes:410000,cssGzipBytes:65000};
export function measureInitialBundle(dist,manifest){
  const totals={jsBytes:0,jsGzipBytes:0,cssBytes:0,cssGzipBytes:0};
  for(const name of initialFiles(manifest)){
    if(!/\.(?:m?js|css)$/.test(name))continue;
    const root=path.resolve(dist),file=path.resolve(root,name);
    if(!file.startsWith(root+path.sep))throw Error('Invalid manifest asset path');
    const data=fs.readFileSync(file);
    const kind=name.endsWith('.css')?'css':'js';
    totals[kind+'Bytes']+=data.length;
    totals[kind+'GzipBytes']+=gzipSync(data,{level:9}).length;
  }
  return totals;
}
export function budgetFailures(totals,limits=budgets){
  return Object.keys(limits).filter(key=>totals[key]>limits[key]);
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){
  const dist=fileURLToPath(new URL('../dist/',import.meta.url));
  const manifest=JSON.parse(fs.readFileSync(path.join(dist,'.vite/manifest.json'),'utf8'));
  const totals=measureInitialBundle(dist,manifest);
  console.log('MANDOB_INITIAL_BUNDLE '+JSON.stringify({totals,budgets}));
  const failures=budgetFailures(totals);
  if(failures.length){
    console.error('Initial bundle exceeds budget: '+failures.join(', '));
    process.exitCode=1;
  }
}
