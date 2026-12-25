import {readAppSource} from '../test-support/sourceInventory.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=readAppSource();
const css=readFileSync(new URL('../src/company-violet-theme.css',import.meta.url),'utf8');
const menus=app.slice(app.indexOf('const menus:'));
const companyMenu=menus.slice(menus.indexOf('COMPANY_ADMIN:['),menus.indexOf('TEAM_MANAGER:['));
const keys=[...companyMenu.matchAll(/\['([^']+)','[^']+'\]/g)].map(match=>match[1]);
test('company menu contains V2 navigation once, with no repeated medical tabs',()=>{
  assert.equal(keys.length,new Set(keys).size,'Every company key must be unique');
  for(const key of ['doctors','pharmacies','hospitals'])
    assert.equal(keys.filter(item=>item===key).length,1,key+' duplicated');
  const expected=['dashboard','governorates','teams','users','areas','doctors','pharmacies',
    'hospitals','coverage','sales','cycles','settings','access','products'];
  assert.deepEqual(keys.slice(0,expected.length),expected);
  assert.match(companyMenu,/\['reports','التقارير'\]/);
  assert.match(companyMenu,/\['sales','المبيعات'\]/);
  assert.match(companyMenu,/\['cycles','السايكل'\]/);
  assert.match(companyMenu,/\['settings','الإعدادات'\]/);
  assert.match(companyMenu,/\['access','الأدوار والموظفون'\]/);
});
test('reports tab is visible for company administrators, managers and reps',()=>{
  const managerMenu=menus.slice(menus.indexOf('TEAM_MANAGER:['),menus.indexOf('REP:['));
  const repMenu=menus.slice(menus.indexOf('REP:['));
  assert.match(companyMenu,/\['reports','التقارير'\]/);
  assert.match(managerMenu,/\['reports','التقارير'\]/);
  assert.match(repMenu,/\['reports','التقارير'\]/);
  const companyLayout=app.slice(app.indexOf('function PageLayout('),app.indexOf("if(user.role==='COMPANY_ADMIN'){",app.indexOf('function PageLayout(')));
  assert.match(companyLayout,/'sales','cycles','settings','access','products','visits','reports','leaves','frequency'/);
  assert.doesNotMatch(companyLayout,/'coverage'/);
  assert.match(app,/case 'areas':return <CompanyCoveragePage/);
  assert.match(app,/case 'coverage':case 'area-coverage':return <Navigate to=\{routePath\(user.role,'areas'\)/);
  assert.doesNotMatch(companyLayout,/'coverage','reports','cycles'/);
  assert.match(app,/case 'reports':return <CompanyReportWorkspace/);
  assert.match(app,/case 'visits':return <div className="company-manager-parity"><ManagerVisits/);
  assert.match(app,/case 'leaves':return <div className="company-manager-parity"><ManagerLeaves/);
});
test('company cycle, settings and access are distinct routable pages',()=>{
  const from=app.indexOf('function CompanyAdminRoute(');
  const to=app.indexOf('function PageContent(',from);
  const route=app.slice(from,to);
  for(const key of ['cycles','settings','access'])
    assert.ok(route.includes("case '"+key+"':"),'Missing '+key+' route');
  assert.match(app,/function CompanyCyclePage/);
  assert.match(app,/function CompanyAccessPage/);
  assert.match(app,/company-mobile-nav" aria-label="تنقل مدير الشركة">\s*\{visibleMenu.map/);
  assert.match(css,/\.company-legacy-shell \.company-access-role-grid/);
});
test('cycle writes do not overwrite general settings and vice versa',()=>{
  const from=app.indexOf('function CompanyCyclePage(');
  const to=app.indexOf('function CompanySettingsPage(',from);
  const cycle=app.slice(from,to);
  const general=app.slice(to,app.indexOf('function CompanyAccessPage(',to));
  for(const field of ['cycleStart','cycleEnd','frequencyA','frequencyB','frequencyC','workingDays'])
    assert.ok(cycle.includes(field),'Missing cycle field '+field);
  for(const field of ['annualLeaveBalance','targetACoverage','managerInstructions'])
    assert.ok(general.includes(field),'Missing general setting '+field);
  assert.doesNotMatch(cycle,/annualLeaveBalance:Number\(val\(fd/);
  assert.doesNotMatch(general,/frequencyA:Number\(val\(fd/);
  assert.doesNotMatch(general,/workingDays:fd\.getAll/);
});

test('province coverage shows actual remaining goals rather than low-coverage area count',()=>{
  const dashboard=app.slice(app.indexOf('function CompanyAdminDashboard('),app.indexOf('function CompanyGovernoratesPage('));
  const coverage=app.slice(app.indexOf('function CompanyCoveragePage('),app.indexOf('function CompanyDataPage('));
  assert.match(dashboard,/remaining:Math\.max\(0,govTarget-govDone\)/);
  assert.match(dashboard,/>\{item\.remaining\}<\/td>/);
  assert.doesNotMatch(dashboard,/>\{item\.attention\}<\/td>/);
  assert.match(coverage,/remaining:Math\.max\(0,target-done\)/);
  assert.match(coverage,/المتبقي \{row\.remaining\}/);
  assert.match(coverage,/className="company-area-coverage-section"/);
  assert.match(coverage,/\['المتبقي',row\.remaining\]/);
  assert.match(coverage,/إحصائيات كل منطقة/);
});

test('company roles and employees have independent in-page sections, without custom role writes',()=>{
  const access=app.slice(app.indexOf('function CompanyAccessPage('),app.indexOf('function CompanyAdminRoute('));
  assert.match(access,/aria-label="أقسام الأدوار والموظفين"/);
  assert.match(access,/id="company-access-roles"/);
  assert.match(access,/id="company-access-staff"/);
  assert.match(access,/className="company-access-role-grid"/);
  assert.match(access,/className="v2-table company-access-table"/);
  assert.doesNotMatch(access,/post\('\/company\/access\/roles'/);
});

test('company sales navigation is visible and the dedicated sales role retains its isolated workspace',()=>{
  assert.match(app,/React\.lazy\(\(\)=>import\('\.\.\/CompanySalesPage'\)\)/);
  assert.match(app,/case 'sales':return <CompanySalesPage/);
  assert.match(menus,/SALES_MANAGER:\[\['visits','زياراتي'\],\['sales','المبيعات'\]\]/);
  assert.match(app,/if\(user\.role==='SALES_MANAGER'\)return <SalesManagerPage[^>]+section=\{section==='sales'\?'sales':'visits'\}/);
  assert.match(companyMenu,/\['sales','المبيعات'\]/);
  const managerMenu=menus.slice(menus.indexOf('TEAM_MANAGER:['),menus.indexOf('REP:['));
  const repMenu=menus.slice(menus.indexOf('REP:['));
  assert.doesNotMatch(managerMenu,/\['sales','المبيعات'\]/);
  assert.doesNotMatch(repMenu,/\['sales','المبيعات'\]/);
});

test('company teams, representatives and areas are independently accessible',()=>{
  assert.match(companyMenu,/\['teams','الفرق'\],\['users','المندوبين'\],\['areas','المناطق'\]/);
  assert.match(app,/case 'teams':case 'users':return <CompanyTeamsPage key=\{section\} mode=\{section\}/);
  assert.match(app,/mode==='users'&&<CompanyRepresentativesTable/);
  assert.match(app,/mode==='teams'&&\(!teams/);
});
