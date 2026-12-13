'use strict';
// Candidate-only transformation. Run against the disposable CI checkout,
// never the deployed directory. Leave the current runtime and lock untouched.
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(process.argv[2]||'');
const profile=process.argv[3];
if(process.env.GITHUB_ACTIONS!=='true'||!['prisma7','excel','combined','glob','combined-glob','prisma6-patched','prisma7-patched'].includes(profile))
  throw Error('Candidate preparation is restricted to CI');
const expected=path.resolve(process.env.RUNNER_TEMP,'mandob-upgrade','backend');
if(root!==expected)throw Error('Use the isolated candidate workspace');
function edit(file,oldText,newText){
  const filename=path.join(root,file);
  const old=fs.readFileSync(filename,'utf8');
  if(old.split(oldText).length!==2)throw Error('Unexpected baseline: '+file);
  fs.writeFileSync(filename,old.replace(oldText,()=>newText));
}
function write(file,content){
  const target=path.join(root,file);
  if(fs.existsSync(target))throw Error('Candidate file already exists: '+file);
  fs.writeFileSync(target,content);
}
const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
if(['prisma7','combined','combined-glob','prisma7-patched'].includes(profile)){
  if(pkg.dependencies['@prisma/client']!=='6.19.3')throw Error('Unexpected Prisma baseline');
  pkg.dependencies['@prisma/client']='7.10.1';
  pkg.dependencies['@prisma/adapter-pg']='7.10.1';
  pkg.devDependencies.prisma='7.10.1';
  pkg.overrides['@prisma/config']={effect:'3.22.1'};
  edit('prisma/schema.prisma','  url      = env("DATABASE_URL")\n','');
  edit('src/auth.js',"const prisma = new PrismaClient();",
    "const {PrismaPg}=require('@prisma/adapter-pg');\n"+
    "const {postgresOptions}=require('./postgres-options');\n"+
    "const {pool,schema}=postgresOptions(process.env.DATABASE_URL);\n"+
    "const prisma = new PrismaClient({adapter:new PrismaPg(pool,{schema})});");
  write('prisma.config.js',"'use strict';\nrequire('dotenv').config();\nconst {defineConfig}=require('prisma/config');\nmodule.exports=defineConfig({schema:'prisma/schema.prisma',migrations:{path:'prisma/migrations'},datasource:{url:process.env.DIRECT_DATABASE_URL||process.env.DATABASE_URL}});\n");
  write('src/postgres-options.js',"'use strict';\n"+
    "function postgresOptions(raw){\n"+
    "  let url;try{url=new URL(raw);}catch{throw Error('Invalid DATABASE_URL');}\n"+
    "  if(!['postgresql:','postgres:'].includes(url.protocol))throw Error('Invalid DATABASE_URL');\n"+
    "  function number(name,fallback,min,max){const raw=url.searchParams.get(name);if(raw===null)return fallback;if(!/^\\d+$/.test(raw)||!Number.isSafeInteger(Number(raw))||Number(raw)<min||Number(raw)>max)throw Error('Invalid database pool setting: '+name);return Number(raw);}\n"+
    "  const schema=url.searchParams.get('schema')||'public';\n"+
    "  const max=number('connection_limit',10,1,100);\n"+
    "  const acquire=number('pool_timeout',10,0,600);\n"+
    "  const connect=number('connect_timeout',5,0,600);\n"+
    "  // pg has one connection/acquire timeout, use the smaller nonzero budget.\n"+
    "  const budgets=[acquire,connect].filter(n=>n>0);\n"+
    "  for(const key of ['schema','connection_limit','pool_timeout','connect_timeout','pgbouncer'])url.searchParams.delete(key);\n"+
    "  return {schema,pool:{connectionString:url.href,max,connectionTimeoutMillis:budgets.length?Math.min(...budgets)*1000:0,idleTimeoutMillis:300000}};\n"+
    "}\nmodule.exports={postgresOptions};\n");
}
if(['excel','combined','glob','combined-glob'].includes(profile)){
  // Keep the existing workbook API and validate cross-major transitive overrides
  // separately. Do not silently downgrade ExcelJS or install unofficial forks.
  pkg.overrides.exceljs={uuid:'11.1.1',unzipper:'0.12.5',glob:'14.0.6'};
}
if(['glob','combined-glob'].includes(profile)){
  // npm retained one hoisted glob 7 despite the nested Excel override.
  // Apply the override at its direct parent and resolve a new candidate lock.
  delete pkg.overrides.exceljs.glob;
  pkg.overrides['archiver-utils']={glob:'14.0.6'};
  fs.unlinkSync(path.join(root,'package-lock.json'));
}
if(profile==='prisma6-patched'){
  // Keep the faster existing client; test the patched config-only dependency.
  pkg.overrides['@prisma/config']={effect:'3.22.1','deepmerge-ts':'8.0.0'};
}
if(!Object.keys(pkg.overrides).length)delete pkg.overrides;
fs.writeFileSync(path.join(root,'package.json'),JSON.stringify(pkg,null,2)+'\n');
console.log('Prepared isolated candidate: '+profile);
