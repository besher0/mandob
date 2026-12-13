import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');

test('dashboard shells do not fetch detailed lists just to count them',()=>{
  const shell=read('app/PageLayout.tsx');
  assert.doesNotMatch(shell,/useData\([^\n]*'\/rep-reports'/);
  assert.doesNotMatch(shell,/useData\([^\n]*'\/leaves\?status=PENDING/);
  assert.match(shell,/managerDashboard\?\.reports/);
  assert.match(shell,/managerDashboard\?\.pendingLeaves/);
});
test('manager home only fetches the five recent rounds it displays',()=>{
  const home=read('features/manager/TeamManagerHome.tsx');
  assert.match(home,/useData\('\/visits\?limit=5&offset=0'/);
  assert.match(home,/\(visits\|\|\[\]\)\.slice\(0,5\)/);
  assert.match(home,/personalTotals\.get\(repId\)/);
});
test('company home avoids unused dashboard and frequency payloads',()=>{
  const home=read('features/company/CompanyDashboard.tsx');
  assert.doesNotMatch(home,/useData\('\/(?:dashboard|settings|analytics\/summary)'/);
  assert.match(home,/useData\('\/analytics\/area-coverage'/);
  assert.match(home,/governorates\.filter\(gov=>governorate==='all'\|\|gov===governorate\)\.map/);
});

test('company home requests the area-only projection of the weekly report',()=>{
  const home=read('features/company/CompanyDashboard.tsx');
  assert.match(home,/&view=area-targets/);
});

test('representative home uses count-only weekly report view',()=>{
  const home=read('features/rep/RepHome.tsx');
  assert.match(home,/&view=target-count/);
  assert.match(home,/rollingWeek\.totalTargets/);
});

test('representative home uses compact plan and coverage-only payloads',()=>{
  const home=read('features/rep/RepHome.tsx');
  assert.ok(home.includes("useData('/rep-plan?view=home'"));
  assert.ok(home.includes("useData('/analytics/area-coverage'"));
  assert.ok(home.includes('plan.productCount'));
  assert.ok(!home.includes('/analytics/rep-overview'));
  assert.ok(!home.includes('plan.products.length'));
  assert.ok(read('features/rep/RepPlanProducts.tsx').includes("useData('/rep-plan'"));
});

test('representative home only requests workspace counters',()=>{
  const home=read('features/rep/RepHome.tsx');
  assert.ok(home.includes("useData('/rep-workspace-summary?view=home'"));
  assert.ok(!home.includes('workspace?.visitCounts'));
  assert.ok(read('features/rep/RepPlanProducts.tsx').includes("useData('/rep-workspace-summary'"));
});
