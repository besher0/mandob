'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createRequire}=require('node:module');
const {PassThrough}=require('node:stream');
const {finished}=require('node:stream/promises');
const root=path.resolve(process.argv[2]||'');
if(process.env.GITHUB_ACTIONS!=='true'||root!==path.resolve(process.env.RUNNER_TEMP,'mandob-upgrade','backend'))
  throw Error('Run only in isolated CI candidate');
const requireCandidate=createRequire(path.join(root,'package.json'));
const lock=requireCandidate('./package-lock.json');
const globs=Object.entries(lock.packages).filter(([p])=>/(?:^|\/)glob$/.test(p));
assert.ok(globs.length>0);
for(const [p,v] of globs)assert.equal(v.version,'14.0.6','Unpatched glob at '+p);
async function main(){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'mandob-archive-'));
  try{
    fs.writeFileSync(path.join(temp,'one.txt'),'one');
    fs.writeFileSync(path.join(temp,'two.txt'),'two');
    const archiver=requireCandidate('archiver');
    const util=requireCandidate('archiver-utils');
    // archiver-utils old API must still work with modern glob.
    const expanded=util.file.expand({cwd:temp},['*.txt']);
    assert.deepEqual(expanded.slice().sort(),['one.txt','two.txt']);
    const archive=archiver('zip');
    const output=new PassThrough();
    const chunks=[];
    output.on('data',chunk=>chunks.push(chunk));
    archive.on('error',error=>output.destroy(error));
    archive.pipe(output);
    archive.glob('*.txt',{cwd:temp});
    await Promise.all([archive.finalize(),finished(output)]);
    const zip=await requireCandidate('yauzl').fromBufferPromise(Buffer.concat(chunks));
    try{
      const names=[];
      for await(const entry of zip.eachEntry())names.push(entry.fileName);
      assert.deepEqual(names.sort(),['one.txt','two.txt']);
    }finally{zip.close();}
    console.log('Archive glob compatibility passed; all glob versions are patched.');
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
