'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

function listJavaScriptFiles(root,dirs=['src','scripts','test-v2']){
  const files=[];
  function walk(dir){
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const filename=path.join(dir,entry.name);
      if(entry.isSymbolicLink())throw new Error('Unexpected symlink in checked source tree');
      if(entry.isDirectory())walk(filename);
      else if(entry.isFile()&&/\.(?:js|cjs|mjs)$/.test(entry.name))files.push(filename);
    }
  }
  for(const dir of dirs)walk(path.join(root,dir));
  return files.sort();
}
function checkJavaScript(root,{run=spawnSync,logger=console}={}){
  const files=listJavaScriptFiles(root);
  if(!files.length)throw new Error('No JavaScript files found');
  let failed=0;
  for(const filename of files){
    const result=run(process.execPath,['--check',filename],{stdio:'inherit'});
    if(result.error||result.status!==0){
      failed++;
      logger.error('Syntax check failed: '+path.relative(root,filename));
    }
  }
  logger.info('Syntax check: '+(files.length-failed)+'/'+files.length+' files passed');
  return failed===0;
}
if(require.main===module){
  try{process.exitCode=checkJavaScript(path.resolve(__dirname,'..'))?0:1;}
  catch{console.error('Unable to complete JavaScript syntax checks');process.exitCode=1;}
}
module.exports={listJavaScriptFiles,checkJavaScript};
