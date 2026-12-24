import {readAppSource} from '../test-support/sourceInventory.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=readAppSource();
const routes=readFileSync(new URL('../../../backend/src/routes/medical.js',import.meta.url),'utf8');
const view=app.slice(app.indexOf('function CompanyDataPage('),
  app.indexOf('function companyPrintReport('));
test('company medical tabs list every province by default and support multi-area doctors',()=>{
  assert.match(view,/governorate!=='all'\?governorate:'all'/);
  assert.match(view,/city==='all'\|\|companyCity\(area\)===city/);
  assert.match(view,/row\.doctorAreas\|\|\[\]/);
  assert.match(view,/medicalAreas\(row\)/);
  assert.match(view,/city!=='all'&&/);
  assert.doesNotMatch(view,/if\(!city\|\|rowCity!==city\)/);
});
test('company doctor specialty filter works with search, province and area filters',()=>{
  assert.match(view,/const \[specialtyFilter,setSpecialtyFilter\]=useState\(''\)/);
  assert.match(view,/aria-label="فلترة اختصاص الطبيب"/);
  assert.match(view,/<option value="">كل الاختصاصات<\/option>/);
  assert.match(view,/doctorSpecialties\.map/);
  assert.match(view,/tab==='doctors'&&specialtyFilter&&String\(row\.specialty\|\|''\)\.trim\(\)!==specialtyFilter/);
  assert.match(view,/setSpecialtyFilter\(''\)/);
  assert.match(view,/اختصاص: \{specialtyFilter\}/);
});
test('company creation buttons work without selecting a province first',()=>{
  assert.match(view,/onClick=\{\(\)=>\{setSelected\(null\);setModal\('add'\)\}\}/);
  assert.doesNotMatch(view,/disabled=\{!city\|\|!cityAreas\.length\}/);
  for(const kind of ['doctors','pharmacies','hospitals']){
    assert.match(view,new RegExp("post\\('/'\\+tab,body\\)"));
    assert.match(routes,new RegExp("route\\('post','/api/"+kind+"'"));
    assert.match(routes,new RegExp("route\\('get','/api/"+kind+"'"));
  }
  assert.match(view,/cityAreas\.find\(\(item:Any\)=>item\.id===val\(fd,'areaId'\)\)/);
  assert.match(view,/if\(!area\)throw Error/);
  assert.match(view,/const body:Any=\{name:val\(fd,'name'\),areaId:area\.id\}/);
});

test('company lists medical records without waiting for the unrelated area request',()=>{
  const page=app.slice(app.indexOf('function CompanyDataPage('),
    app.indexOf('function companyPrintReport('));
  assert.match(page,/currentMedicalData=tab==='doctors'/);
  assert.match(page,/medicalLoading=currentMedicalData===null/);
  assert.match(page,/directById\.get\(id\)/);
  assert.match(page,/if\(city!=='all'/);
  assert.match(page,/لم يرجع السيرفر أي سجلات/);
  assert.match(page,/عرض كل \{currentLabel\}/);
  assert.doesNotMatch(page,/\(!areas\|\|!allRows\.length\)/);
});


test('company medical table matches team-manager columns and keeps company actions',()=>{
  const manager=app.slice(app.indexOf('function LegacyManagerMedicalPage('),
    app.indexOf('function LegacyManagerAreasPage('));
  const headings=source=>source.match(/<th>التصنيف<\/th><th>المنطقة<\/th>[\s]*<th>آخر زيارة<\/th><th>الزيارات<\/th><th>نسبة التغطية<\/th><th><\/th>/);
  assert.ok(headings(manager));
  assert.ok(headings(view));
  assert.match(view,/className="manager-medical-specialty-heading"/);
  assert.match(view,/aria-expanded=\{!collapsedSpecialties.includes\(specialty\)\}/);
  assert.match(view,/const shown=rows.slice\(currentPage\*pageSize,\(currentPage\+1\)\*pageSize\)/);
  assert.match(view,/\[includeArchived,setIncludeArchived\]=useState\(false\)/);
  assert.match(view,/aria-label="فلترة الفريق"/);
  assert.match(view,/teamAreaIds.has\(area.id\)/);
  assert.match(view,/status==='attention'.*coverage<50/);
  assert.match(view,/\/manager\/medical-stats\?directory=true&kind=/);
  assert.match(view,/onToggleStatus=\{toggleStatus\}/);
  assert.match(view,/<DoctorExcelImport done=/);
  assert.match(view,/downloadFile\('\/api\/reports\/medical.xlsx/);
  // Listing a team's current areas must not restrict the company visit total.
  assert.doesNotMatch(view,/medical-stats[^'\n]*teamId/);
});
