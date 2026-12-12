'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'../src');
// Read every domain module, not only the composition root.
function readRouteSources(){
  return fs.readdirSync(path.join(root,'routes')).filter(name=>name.endsWith('.js')).sort()
    .map(name=>fs.readFileSync(path.join(root,'routes',name),'utf8')).join('\n')+
    ['analytics-routes.js','report-routes.js','leave-routes.js'].map(name=>'\n'+fs.readFileSync(path.join(root,name),'utf8')).join('');
}
module.exports={readRouteSources};
