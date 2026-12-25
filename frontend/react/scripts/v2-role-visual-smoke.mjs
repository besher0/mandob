// Capture actual Chromium renderings for role workspaces at desktop and mobile
// widths. Mock API data is for layout smoke checks only, not production UAT
// or proof of pixel-level parity with mandob-v2.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {promises as fs} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'..');
const output=path.resolve(root,'..','..','visual-v2-role-evidence');
const origin='http://127.0.0.1:5174';
const pages={
  SUPER_ADMIN:['companies'],
  PRODUCT_MANAGER:['dashboard','inbox'],
  COMPANY_ADMIN:['dashboard','governorates','teams','coverage','reports',
    'cycles','settings','access','users','products','areas','doctors','pharmacies','hospitals','visits','leaves','frequency','area-coverage'],
  TEAM_MANAGER:['dashboard','users','teams','doctors','pharmacies','hospitals','areas',
    'visits','reports','leaves','frequency','products','settings','area-coverage'],
  REP:['dashboard','analytics','analysis-detail','reports','profile','doctors',
    'pharmacies','hospitals','areas','plan-products','rep-settings','new-visit',
    'visits','new-leave','leaves','frequency','area-coverage']
};
const prefixes={PRODUCT_MANAGER:'product-manager',SUPER_ADMIN:'super-admin',COMPANY_ADMIN:'company',TEAM_MANAGER:'manager',REP:'rep'};
const user=(role)=>({
  id:'11111111-1111-4111-8111-111111111111',
  companyId:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  teamId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name:'مستخدم اختبار المطابقة',username:'visual-fixture',active:true,role
});
const fixtures=(url,role)=>{
  const p=new URL(url).pathname;
  if(p==='/api/me'||p==='/api/login')return {user:user(role)};
  const query=new URL(url).searchParams;
  if(role==='PRODUCT_MANAGER'){
    if(p==='/api/product-manager/targets')return {teams:[{id:'one',name:'فريق حلب'}],reps:[{id:'rep',name:'سامي'}]};
    if(p==='/api/product-manager/inbox')return [{id:'in',authorName:'سامي',body:'طلب عينات إضافية',createdAt:'2026-11-04T10:00:00Z'}];
    if(p==='/api/product-manager/notes')return [{id:'out',targetType:'TEAM',targetId:'one',
      body:'يرجى متابعة توفر العينات في الصيدليات.',createdAt:'2026-11-04T11:30:00Z'}];
    return {};
  }
  if(role==='COMPANY_ADMIN'||role==='TEAM_MANAGER'){
    if(p==='/api/rep-reports')return {items:[{id:'saved',repName:'سامي أحمد',totalTargets:7,
      createdAt:'2026-11-03T12:00:00Z'}],nextCursor:null};
    if(p==='/api/rep-reports/saved')return {repName:'سامي أحمد',snapshot:{
      from:'2026-11-01',to:'2026-11-03',totalTargets:7,tours:1,
      rows:[{id:'visit',type:'DOCTOR',date:'2026-11-02',targets:[{name:'د. هدى',area:'المركز'}]}]
    }};
    if(p==='/api/leaves')return [{id:'leave',repName:'سامي أحمد',status:'PENDING',type:'سنوية',
      fromDate:'2026-11-04',toDate:'2026-11-05',reason:'إجازة عائلية'}];
    if(role==='COMPANY_ADMIN'&&p==='/api/teams')return [{id:'one',name:'فريق حلب'},{id:'two',name:'فريق دمشق'}];
    const teamId=query.get('teamId');
    if(p==='/api/analytics/summary'){
      const own=role==='TEAM_MANAGER'?user(role).teamId:teamId||'one';
      const items=[
        {id:'first',name:'د. هدى',teamId:own,specialty:'قلبية',grade:'A',target:4,done:2,lastVisit:'2026-11-03'},
        {id:'second',name:'د. أحمد',teamId:own,specialty:'داخلية',grade:'B',target:2,done:0}
      ];
      if(!teamId&&role==='COMPANY_ADMIN')items.push({id:'third',name:'د. علي',teamId:'two',target:2,done:2});
      return {frequency:{items,cycleStart:'2026-11-01',cycleEnd:'2026-11-30'},coverage:{
        teamTotals:[{groupKey:'team:'+own,teamId:own,teamName:'فريق حلب',target:6,done:2,coverage:33}],
        areas:[{areaId:'central',areaName:'المركز',groupKey:'team:'+own,target:6,done:2,coverage:33}]
      }};
    }
    if(p==='/api/manager/visit-distribution')return {from:'2026-11-01',to:'2026-11-30',
      byType:{DOCTOR:teamId?2:4,PHARMACY:1,HOSPITAL:0},byRep:[{id:'rep',name:'سامي أحمد',coverage:67}],
      byProduct:[{id:'p',name:'صنف أول',promotions:2,quantity:4}]};
  }
  if(p==='/api/manager/assigned-teams')return {teams:[],activeTeamId:null};
  if(role==='REP'&&p==='/api/areas')return [{id:'fixture-area',name:'المدينة'}];
  // Non-empty medical rows exercise the v2 table layout and overflow path.
  if(role==='REP'&&p==='/api/doctors')return [
    {id:'fixture-doctor',name:'د. ليلى محمد',grade:'A',specialty:'قلبية',
      target:6,area:{id:'fixture-area',name:'المدينة'}}
  ];
  if(role==='REP'&&p==='/api/pharmacies')return [
    {id:'fixture-pharmacy',name:'صيدلية المدينة',grade:'B',kind:'مستقلة',
      target:2,area:{id:'fixture-area',name:'المدينة'}}
  ];
  if(role==='REP'&&p==='/api/hospitals')return [
    {id:'fixture-hospital',name:'مشفى المدينة',category:'خاص',
      target:1,area:{id:'fixture-area',name:'المدينة'}}
  ];
  if(role==='REP'&&p==='/api/reps/'+user('REP').id+'/doctors')return [
    {id:'fixture-doctor',name:'د. ليلى محمد',grade:'A',specialty:'قلبية',
      area:{id:'fixture-area',name:'المدينة'},doctorAreas:[]}
  ];
  if(p==='/api/rep-workspace-summary')return {
    doctors:{total:2,unvisited:1,unvisitedA:0,coverage:25,remainingVisits:6,gradeA:1,
      unvisitedAAreas:[]},
    visitCounts:{doctors:{'fixture-doctor':2}},
    visitTargets:{doctors:{'fixture-doctor':6}},
    lastVisitDates:{doctors:{'fixture-doctor':'2026-11-22'}},
    pharmacies:{total:0,unvisited:0,coverage:0},
    hospitals:{total:0,needsVisit:0,coverage:0}
  };
  if(p==='/api/rep-plan')return {products:[],productCount:0,dailyTarget:8,targetACoverage:80,
    managerInstructions:''};
  if(p==='/api/rep-report')return {
    from:'2026-11-21',to:'2026-11-22',tours:1,totalTargets:2,
    byType:{DOCTOR:1,PHARMACY:1,HOSPITAL:0},averagePerWorkingDay:1,
    workingDays:2,cycleCoverage:25
  };
  if(role==='REP'&&p==='/api/rep-reports'){
    const query=new URL(url).searchParams;
    if(query.get('paginated')==='true'){
      const id='33333333-3333-4333-8333-333333333333';
      const oldId='44444444-4444-4444-8444-444444444444';
      const saved=(id,label)=>({id,from:'2026-11-01',to:'2026-11-03',
        totalTargets:2,tours:1,repName:label,createdAt:'2026-11-03T12:00:00Z'});
      if(query.has('cursor'))return {items:[saved(oldId,'تقرير أقدم')],nextCursor:null};
      return {items:[saved(id,'تقرير أول'),saved('55555555-5555-4555-8555-555555555555','تقرير ثان')],
        nextCursor:id};
    }
    return [];
  }
  if(p==='/api/analytics/rep-overview')return {
    frequency:{items:[
      {id:'fixture-doctor',teamId:user('REP').teamId,name:'د. ليلى محمد',
        grade:'A',specialty:'قلبية',area:'المدينة',done:2,target:6,coverage:33},
      {id:'fixture-unvisited-doctor',teamId:user('REP').teamId,name:'د. عمر',
        grade:'B',specialty:'داخلية',area:'المدينة',done:0,target:2,coverage:0}
    ],cycleStart:'2026-11-01',cycleEnd:'2026-11-30',
    periodStart:'2026-11-01',periodEnd:'2026-11-30'},
    coverage:{areas:[{areaId:'fixture-area',groupKey:'team:'+user('REP').teamId,
      areaName:'المدينة',doctors:2,gradeA:1,unvisited:1,done:2,target:8,coverage:25}],
      teamTotals:[]}
  };
  if(role==='REP'&&p==='/api/analytics/product-performance')return {
    cycleStart:'2026-11-01',cycleEnd:'2026-11-30',
    periodStart:'2026-11-01',periodEnd:'2026-11-30',
    totalPromotions:2,totalQuantity:8,items:[
      {id:'fixture-product',name:'صنف أساسي',promotions:2,quantity:8,
        assigned:true,lastPromotedAt:'2026-11-22'}
    ]
  };
  if(role==='REP'&&p==='/api/analytics/product-performance/fixture-product')return {
    id:'fixture-product',name:'صنف أساسي',promotions:2,quantity:8,
    rows:[{visitId:'fixture-visit',visitDate:'2026-11-22',quantity:8,
      locationAccuracy:8,type:'DOCTOR',targets:[{name:'د. ليلى',areaName:'المدينة'}]}]
  };
  if(role==='REP'&&p==='/api/analytics/cycles')return {
    items:[
      {startDate:'2026-11-01',endDate:'2026-11-30',current:true,
        visits:3,targets:5,uniqueDoctors:2,areas:1,productPromotions:2,quantity:8},
      {startDate:'2026-10-01',endDate:'2026-10-31',current:false,
        visits:2,targets:4,uniqueDoctors:1,areas:1,productPromotions:1,quantity:4}
    ]
  };
  if(p==='/api/weekly-visits-count')return {count:0};
  if(p==='/api/dashboard')return {reps:0,doctors:0,pharmacies:0,hospitals:0,visits:0,
    pendingLeaves:0,reports:0};
  if(p==='/api/company/cycles')return {
    items:[{id:'fixture-cycle',name:'سايكل 2026-11-01',startDate:'2026-11-01',
      endDate:'2026-11-30',current:true,status:'الحالي'}],hasMore:false,offset:0,limit:20
  };
  if(p==='/api/settings'||p==='/api/cycle-settings')return {
    cycleStart:'2026-11-01',cycleEnd:'2026-11-30',
    workingDays:[0,1,2,3,4,6],frequencyA:6,frequencyB:2,frequencyC:1
  };
  if(p==='/api/analytics/area-coverage')return role==='REP'?{
    areas:[{areaId:'fixture-area',groupKey:'team:'+user('REP').teamId,
      areaName:'المدينة',doctors:2,gradeA:1,unvisited:1,done:2,target:8,coverage:25}],
    teamTotals:[]
  }:{areas:[],teamTotals:[]};
  if(p==='/api/analytics/frequency')return {
    items:[],personalItems:[],cycleStart:'2026-11-01',cycleEnd:'2026-11-30'
  };
  if(p==='/api/manager/team-weekly-activity')return {
    start:'2026-11-16',days:[],perRep:[],lastByRep:[]
  };
  return [];
};
async function waitForVite(){
  for(let tries=0;tries<80;tries++){
    try{if((await fetch(origin)).ok)return;}catch{}
    await new Promise(r=>setTimeout(r,250));
  }
  throw Error('Local Vite server was not ready');
}
const server=spawn('npm',['run','dev','--','--host','127.0.0.1','--port','5174','--strictPort'],{
  cwd:root,stdio:'ignore',env:{...process.env,BROWSER:'none'}
});
let browser;
const captures=[];
const shellFailures=[];
const chromeFailures=[];
const detailInteractions=[];
try{
  await fs.mkdir(output,{recursive:true});
  await waitForVite();
  browser=await chromium.launch({headless:true});
  for(const [viewportName,viewport] of [
    ['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]
  ]){
    for(const [role,entries] of Object.entries(pages)){
      const context=await browser.newContext({
        viewport,deviceScaleFactor:1,geolocation:{latitude:33.52,longitude:36.29},
        permissions:['geolocation'],locale:'ar'
      });
      await context.route('**/api/**',async route=>{
        await route.fulfill({status:200,contentType:'application/json',
          body:JSON.stringify(fixtures(route.request().url(),role))});
      });
      const page=await context.newPage();
      const pageErrors=[];
      page.on('pageerror',e=>pageErrors.push(String(e.message)));
      for(const section of entries){
        const url=origin+'/'+prefixes[role]+'/'+section;
        const current={role,section,viewport:viewportName,url,pageErrors:[]};
        try{
          if(role==='COMPANY_ADMIN'&&['doctors','pharmacies','hospitals'].includes(section)){
            // Company directory fixture: two teams, three entities (including
            // an archived row); coverage remains company-wide after filtering.
            const areaA={id:'medical-a',name:'منطقة المدينة',city:'دمشق'};
            const areaB={id:'medical-b',name:'منطقة الريف',city:'حلب'};
            const medicalRows=[
              {id:'medical-one',name:'جهة أولى',specialty:'قلبية',grade:'A',kind:'مستقلة',category:'خاص',
                target:4,area:areaA,areaId:areaA.id,active:true},
              {id:'medical-two',name:'جهة ثانية',specialty:'داخلية',grade:'B',kind:'مستقلة',category:'خاص',
                target:2,area:areaB,areaId:areaB.id,active:true},
              {id:'medical-archived',name:'جهة مؤرشفة',specialty:'قلبية',grade:'A',kind:'مستقلة',category:'خاص',
                target:4,area:areaA,areaId:areaA.id,active:false}
            ];
            await page.route(/\/api\/(?:areas|teams|specialties|provinces|doctors|pharmacies|hospitals|manager\/medical-stats)(?:\?|$)/,
              route=>{
                const url=new URL(route.request().url()),query=url.searchParams;
                const visible=medicalRows.filter(row=>row.active||query.get('includeArchived')==='true'||
                  query.get('entityId')===row.id);
                let body;
                if(url.pathname==='/api/areas')body=query.get('teamId')==='medical-team-a'?[areaA]:
                  query.get('teamId')==='medical-team-b'?[areaB]:[areaA,areaB];
                else if(url.pathname==='/api/teams')body=[
                  {id:'medical-team-a',name:'فريق دمشق'},{id:'medical-team-b',name:'فريق حلب'}];
                else if(url.pathname==='/api/provinces')body=[{name:'دمشق'},{name:'حلب'}];
                else if(url.pathname==='/api/specialties')body=['قلبية','داخلية'];
                else if(url.pathname==='/api/manager/medical-stats')body=visible
                  .filter(row=>!query.has('entityId')||row.id===query.get('entityId'))
                  .map(row=>({id:row.id,lastVisit:row.id==='medical-one'?'2026-11-20':null,
                    total:row.id==='medical-one'?3:0,cycleCount:row.id==='medical-one'?3:0,
                    coverage:row.id==='medical-one'?75:0}));
                else body=visible;
                return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
              });
          }
          if(role==='COMPANY_ADMIN'&&section==='products'){
            await page.route('**/api/sample-stock',route=>route.fulfill({
              status:200,contentType:'application/json',body:JSON.stringify({
                companyId:user(role).companyId,products:[{id:'sample-medical',name:'صنف عينات',active:true}],
                teams:[{id:'medical-team-a',name:'فريق دمشق',managerAssignments:[]}],
                reps:[],balances:[{productId:'sample-medical',holderType:'COMPANY',holderId:user(role).companyId,quantity:50}]
              })}));
          }
          // Realistic scoped team fixture: table and edit modal, no API writes.
          if(role==='TEAM_MANAGER'&&section==='teams'){
            await page.route('**/api/manager/assigned-teams',route=>route.fulfill({
              status:200,contentType:'application/json',
              body:JSON.stringify({teams:[{
                id:'fixture-team',name:'فريق المدينة',province:{name:'دمشق'},
                coverage:52,users:[],specialties:[],products:[]
              }],activeTeamId:'fixture-team'})
            }));
          }
          if(role==='COMPANY_ADMIN'&&section==='teams'){
            // Legacy Team does NOT have a province field. This fixture must
            // match the real API to exercise multi-city location fallback.
            const fakeTeam={id:'fixture-company-team',name:'فريق دمشق'};
            const fakeManager={id:'fixture-manager',name:'مدير الاختبار',
              role:'TEAM_MANAGER',teamId:fakeTeam.id,managedTeams:[{teamId:fakeTeam.id}]};
            const otherManager={id:'fixture-manager-b',name:'المدير البديل',
              role:'TEAM_MANAGER',teamId:null,managedTeams:[]};
            const areas=[
              {id:'fixture-city-north',name:'منطقة الشمال',city:'حلب'},
              {id:'fixture-city-south',name:'منطقة الجنوب',city:'دمشق'}
            ];
            const fakeRep={id:'fixture-rep-1',name:'مندوب المدينتين',
              role:'REP',active:true,teamId:fakeTeam.id,
              repAreas:areas.map(area=>({areaId:area.id,area}))};
            const routes={
              '**/api/teams':[fakeTeam],
              '**/api/users':[fakeManager,otherManager,fakeRep],
              '**/api/areas':areas,
              '**/api/company/reps**':{items:[fakeRep],total:1}
            };
            await page.route('**/api/teams/fixture-company-team/manager',
              route=>route.fulfill({status:200,contentType:'application/json',
                body:JSON.stringify({teamId:fakeTeam.id,managerId:otherManager.id,
                  previousManagerIds:[fakeManager.id]})}));
            for(const [pattern,data] of Object.entries(routes))
              await page.route(pattern,route=>route.fulfill({
                status:200,contentType:'application/json',body:JSON.stringify(data)}));
          }
          if(role==='COMPANY_ADMIN'&&section==='coverage'){
            const fixtureAreas=[
              {id:'fixture-coverage-city',name:'منطقة المدينة',city:'حلب'},
              {id:'fixture-coverage-country',name:'منطقة الريف',city:'حلب'},
              {id:'fixture-coverage-unassigned',name:'دون تكليف',city:'حلب'}
            ];
            const fixtureCoverage={
              cycleStart:'2026-11-01',cycleEnd:'2026-11-30',
              teamTotals:[
                {groupKey:'team:one',teamName:'فريق ألف',doctors:1,target:6,done:2,coverage:33},
                {groupKey:'team:two',teamName:'فريق باء',doctors:1,target:2,done:0,coverage:0}
              ],
              areas:[
                {areaId:'fixture-coverage-city',areaName:'منطقة المدينة',groupKey:'team:one',
                  teamName:'فريق ألف',target:6,done:2,doctors:1,gradeA:1,unvisited:0},
                {areaId:'fixture-coverage-city',areaName:'منطقة المدينة',groupKey:'team:two',
                  teamName:'فريق باء',target:2,done:0,doctors:1,gradeA:1,unvisited:1},
                {areaId:'fixture-coverage-country',areaName:'منطقة الريف',groupKey:'team:one',
                  teamName:'فريق ألف',target:4,done:4,doctors:1,gradeA:0,unvisited:0}
              ]
            };
            const fixtureRoutes={
              '**/api/analytics/summary*':{
                frequency:{cycleStart:'2026-11-01',cycleEnd:'2026-11-30'},
                coverage:fixtureCoverage
              },
              '**/api/areas':fixtureAreas,
              '**/api/users':[{id:'fixture-coverage-rep',role:'REP',teamId:'one',
                repAreas:[{areaId:'fixture-coverage-city'},{areaId:'fixture-coverage-country'}]}],
              '**/api/teams':[{id:'one',name:'فريق ألف'},{id:'two',name:'فريق باء'}]
            };
            for(const [pattern,data] of Object.entries(fixtureRoutes))
              await page.route(pattern,route=>route.fulfill({
                status:200,contentType:'application/json',body:JSON.stringify(data)}));
          }
          await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000});
          await page.waitForTimeout(role==='REP'?450:220);
          // Lazy routes can finish mounting after the navigation shell is visible.
          // Capture the loaded page and keep the filter, card and count assertions below.
          if(role==='TEAM_MANAGER'&&section==='doctors')
            await page.locator('.manager-toolbar select[aria-label="التصنيف"]').waitFor();
          if(role==='TEAM_MANAGER'&&section==='teams')
            await page.locator('.manager-v2-team-card').first().waitFor();
          if(role==='COMPANY_ADMIN'&&section==='settings')
            await page.locator('#company-settings-editor summary').waitFor();
          if(role==='COMPANY_ADMIN'&&section==='cycles')
            await page.locator('.company-cycle-overview-table tbody tr').first().waitFor();

          if(role==='COMPANY_ADMIN'&&['doctors','pharmacies','hospitals'].includes(section)){
            const first=page.locator('.company-manager-parity tbody tr').filter({hasText:'جهة أولى'});
            await first.waitFor();
            await first.locator('.coverage-cell').getByText('75%',{exact:true}).waitFor();
          }
          if(role==='COMPANY_ADMIN'&&section==='products')
            await page.locator('.company-manager-parity').getByLabel('العملية').waitFor();

          const shell=role==='REP'?'.rep-layout':role==='TEAM_MANAGER'?
            '.manager-legacy-shell':role==='COMPANY_ADMIN'?
            '.company-legacy-shell':'.admin-v2-shell';
          const match=await page.locator(shell).count();
          if(!match)throw Error('Role shell not rendered');
          const measures=await page.locator(shell).first().evaluate(el=>{
            const sidebar=el.querySelector('.sidebar,.company-sidebar');
            const header=el.querySelector('.topbar,.company-topbar');
            const style=n=>n?getComputedStyle(n):null;
            const rect=n=>n?Math.round(n.getBoundingClientRect().width):null;
            const heading=el.querySelector('.rep-desktop-page-heading h1');
            const content=el.querySelector('.main > .page');
            return {background:style(el)?.backgroundColor,
              foreground:style(el)?.color,fontFamily:style(el)?.fontFamily,
              sidebarBackground:style(sidebar)?.backgroundColor,
              sidebarWidth:rect(sidebar),headerBackground:style(header)?.backgroundColor,
              headerPadding:style(header)?.padding,
              titleSize:style(heading)?.fontSize,
              contentMaxWidth:style(content)?.maxWidth,
              headerHeight:header?Math.round(header.getBoundingClientRect().height):null};
          });
          Object.assign(current,measures);
          // Company cycle/access must be exercised on both desktop and mobile.
          if(role==='COMPANY_ADMIN'&&section==='cycles'){
            if(await page.locator('.company-cycle-overview-table tbody tr').count()!==1||
               await page.locator('.company-cycle-page input[name="frequencyA"]').count()!==1||
               await page.locator('.company-cycle-page input[name="workingDays"]').count()!==7)
              throw Error('Company cycle controls are not available');
            detailInteractions.push({role,section,viewport:viewportName,action:'cycle fields'});
          }
          if(role==='COMPANY_ADMIN'&&section==='access'){
            await page.locator('.company-access-roles-table tbody tr').first().waitFor({state:'visible'});
            const staffHeaders=await page.locator('.company-access-table thead th').count();
            const staffEmpty=await page.locator('.company-access-staff .empty').count();
            if(await page.locator('.company-access-roles-table tbody tr').count()!==5||
               await page.locator('.company-access-filters select').count()!==2||
               (staffHeaders!==6&&staffEmpty===0))
              throw Error('Company staff roles table, directory or filters missing');
            const add=page.getByRole('button',{name:'+ إضافة موظف',exact:true});
            await add.click();
            const editor=page.locator('dialog[open]:has(.company-v2-user-create)');
            await editor.waitFor({state:'visible'});
            if(await editor.locator('table,.table-wrap').count())
              throw Error('Duplicate user list appears inside the employee editor');
            if(await editor.locator('form.company-v2-user-create').count()!==1)
              throw Error('Employee create dialog did not render its intended form');
            await editor.locator('.manager-v2-editor-head button').click();
            await editor.waitFor({state:'hidden'});
            detailInteractions.push({role,section,viewport:viewportName,action:'staff create dialog'});
          }
          if(role==='COMPANY_ADMIN'&&section==='settings'){
            if(await page.locator('#company-cycle-coverage').count()!==1||
               await page.locator('#company-general-instructions textarea[name="managerInstructions"]').count()!==1||
               await page.locator('#company-rep-defaults input[name="annualLeaveBalance"]').count()!==1)
              throw Error('Company settings sections are not available');
            detailInteractions.push({role,section,viewport:viewportName,action:'settings sections'});
          }
          // Original pre-parity REP visual structure is the release gate.
          // Do not force the later mandob-v2 color/spacing overrides.
          if(role==='REP'&&section==='dashboard'){
            if(await page.locator('.rep-hub-grid .rep-hub-card').count()<4)
              throw Error('Original representative workspace cards are missing');
            if(await page.locator('.rep-alerts .rep-alert').count()<1)
              throw Error('Original representative alerts are missing');
            if(await page.locator('.rep-desktop-page-heading').count())
              throw Error('Later representative desktop heading was not removed');
          }
          if(role==='REP'&&viewportName==='mobile'){
            const nav=page.locator('.rep-bottom-nav button');
            const labels=await nav.allTextContents();
            const icons=await nav.locator('.rep-nav-icon').evaluateAll((elements,names)=>
              elements.filter((element,index)=>{
                const style=getComputedStyle(element),box=element.getBoundingClientRect();
                const expected='/icons/'+names[index]+'.svg';
                return box.width>0&&box.height>0&&
                  [style.maskImage,style.webkitMaskImage].some(mask=>mask?.includes(expected));
              }).length,['home','analytics','reports','account']);
            const alertBell=page.locator('.rep-header-bell');
            const fab=page.locator('.rep-tour-fab');
            const navExpected=['الرئيسية','التحليل','التقارير','حسابي'];
            const navCorrect=labels.length===4&&
              navExpected.every((label,i)=>labels[i].trim()===label);
            const fabCorrect=section==='new-visit'?(await fab.count())===0:
              (await fab.isVisible());
            const bellCorrect=await alertBell.isVisible();
            if(!navCorrect||icons!==4||!fabCorrect||!bellCorrect){
              chromeFailures.push({role,section,labels,icons,fabCorrect,bellCorrect});
            }
          }
          await page.screenshot({path:path.join(output,
            viewportName+'-'+role.toLowerCase()+'-'+section+'.png'),fullPage:false});
          if(viewportName==='desktop'){
            if(role!=='REP'&&(measures.sidebarWidth!==270||measures.sidebarBackground!=='rgb(255, 255, 255)'))
              shellFailures.push({role,section,measures});
          }
          // Actions below exercise controls on the real rendered page, with
          // mocked API responses; they are not a production permission audit.
          if(role==='REP'&&['doctors','pharmacies','hospitals'].includes(section)){
            const cards=page.locator('.rep-medical-list .rep-medical-card');
            if(await cards.count()!==1)
              throw Error('Original REP medical cards with nonempty fixture did not render');
            const rowText=await cards.first().innerText();
            if(!rowText.includes('آخر زيارة')||!rowText.includes('زيارات السايكل'))
              throw Error('Original medical visit details are missing');
            detailInteractions.push({role,section,viewport:viewportName,action:'original medical cards'});
          }
          if(role==='REP'&&section==='doctors'){
            await page.locator('.rep-filter-toggle').click();
            await page.locator('.rep-filter-sheet[role="dialog"]').waitFor();
            await page.keyboard.press('Shift+Tab');
            const trapped=await page.evaluate(()=>
              Boolean(document.activeElement?.closest('.rep-filter-sheet')));
            if(!trapped)throw Error('Representative sheet did not trap Shift+Tab');
            await page.keyboard.press('Escape');
            if(await page.locator('.rep-filter-sheet').count())
              throw Error('Representative filter sheet did not close with Escape');
            const triggerFocused=await page.evaluate(()=>
              Boolean(document.activeElement?.classList.contains('rep-filter-toggle')));
            if(!triggerFocused)throw Error('Representative filter did not restore opener focus');
            detailInteractions.push({role,section,viewport:viewportName,action:'filter Escape'});
          }
          if(role==='REP'&&section==='dashboard'){
            const doctorAlert=page.locator('.rep-alerts button.rep-alert').filter({
              hasText:'أطباء A غير مزارين'
            });
            if(await doctorAlert.count()!==1)
              throw Error('A-doctor home alert is not an accessible button');
            await doctorAlert.click();
            await page.waitForURL('**/rep/analysis-detail?kind=aDoctors',{timeout:5000});
            await page.locator('.ref-analysis-page-head h2').waitFor({state:'visible',timeout:5000});
            const analysisHeading=await page.locator('.ref-analysis-page-head h2').innerText();
            if(analysisHeading.trim()!=='أطباء A')
              throw Error('A-doctor home alert opened the wrong analysis: '+analysisHeading);
            if(await page.getByText('أطباء A للفريق').count())
              throw Error('A-doctor analysis must not show team scope');
            detailInteractions.push({role,section,viewport:viewportName,
              action:'A-doctor home alert navigates to personal analysis'});
          }
          if(role==='REP'&&section==='areas'){
            const area=page.locator('.rep-area-grid .rep-area-card');
            if(await area.count()!==1)
              throw Error('Original REP area card fixture did not render');
            await area.first().click();
            if(!await page.locator('.rep-legacy-area-detail-hero').isVisible())
              throw Error('Original REP area details were not restored');
            detailInteractions.push({role,section,viewport:viewportName,action:'original area detail'});
          }
          if(role==='REP'&&section==='analytics'){
            if(await page.locator('.rep-analytics-hero .rep-hero-metrics>div').count()!==4)
              throw Error('Original representative analysis counters are missing');
            detailInteractions.push({role,section,viewport:viewportName,action:'personal and team KPI layout'});
          }
          if(role==='REP'&&section==='analysis-detail'){
            const kinds=[
              ['frequency','.ref-distribution','.ref-analysis-doctor'],
              ['unvisited','.ref-analysis-doctor','.ref-analysis-doctor'],
              ['coverage','.ref-analysis-area','.ref-analysis-area'],
              ['aDoctors','.ref-analysis-doctor','.ref-analysis-doctor'],
              ['products','.ref-analysis-product','.ref-analysis-product'],
              ['cycles','.analysis-table','.analysis-table-wrap']
            ];
            for(const [kind,selector,cardSelector] of kinds){
              await page.goto(origin+'/rep/analysis-detail?kind='+kind,{
                waitUntil:'domcontentloaded',timeout:20000
              });
              await page.locator('.rep-analysis-v2-ref '+selector).first().waitFor({
                state:'visible',timeout:7000
              });
              const kpis=page.locator('.rep-analysis-v2-ref .ref-analysis-stats .mini');
              if(await kpis.count()!==3)
                throw Error(kind+' has incorrect v2 KPI card count');
              const card=page.locator('.rep-analysis-v2-ref '+cardSelector).first();
              const appearance=await card.evaluate(element=>{
                const c=getComputedStyle(element);
                return {radius:c.borderRadius,background:c.backgroundColor};
              });
              if(appearance.radius!==(kind==='cycles'?'18px':'20px')||
                  appearance.background!=='rgb(255, 255, 255)')
                throw Error(kind+' card differs from reference style: '+JSON.stringify(appearance));
              if(await page.locator('.ref-analysis-page-head').count()!==1)
                throw Error(kind+' is missing reference page header');
              if(kind==='aDoctors'&&await page.getByText('أطباء A للفريق').count())
                throw Error('A-doctor tab exposes team scope');
              const arrow=page.locator('.ref-analysis-page-head button.back');
              if((await arrow.innerText()).trim()!=='→')
                throw Error(kind+' return arrow has incorrect direction');
              if(['frequency','unvisited','aDoctors'].includes(kind)){
                const doctor=page.locator('.ref-analysis-doctor-meta').first();
                await doctor.waitFor({state:'visible',timeout:5000});
                const specialty=await doctor.innerText();
                const expected=kind==='unvisited'?'داخلية':'قلبية';
                if(!specialty.includes('الاختصاص: '+expected))
                  throw Error(kind+' doctor specialty not displayed: '+specialty);
              }
              if(kind==='coverage'){
                const areaText=await card.innerText();
                if(!areaText.includes('1 أطباء A'))
                  throw Error('Area coverage does not show exact A doctors: '+areaText);
              }
              if(kind!=='cycles'){
                const typography=await card.evaluate(element=>{
                  const name=element.querySelector('strong'),meta=element.querySelector('.meta');
                  return {name:name?getComputedStyle(name).fontSize:null,
                    meta:meta?getComputedStyle(meta).fontSize:null};
                });
                if(typography.name!=='14px'||typography.meta!=='12px')
                  throw Error(kind+' typography differs from v2 reference: '+
                    JSON.stringify(typography));
              }
              await page.screenshot({path:path.join(output,
                viewportName+'-rep-analysis-'+kind+'.png'),fullPage:false});
              detailInteractions.push({role,section:kind,viewport:viewportName,
                action:'reference card and KPI layout'});
            }
          }
          if(role==='REP'&&section==='reports'){
            if(await page.locator('.rep-report-tabs.rep-legacy-tabs button').count()!==3)
              throw Error('Original report tabs were not restored');
            if(await page.locator('.rep-legacy-range input[type="date"]').count()!==2)
              throw Error('Original report date range was not restored');
            if(!await page.locator('.rep-legacy-report-preview').isVisible())
              throw Error('Original report preview was not restored');
            await page.goto(url+'?view=history',{waitUntil:'domcontentloaded'});
            await page.locator('.rep-legacy-report-history .rep-legacy-activity-card').first().waitFor();
            if(await page.locator('.rep-legacy-report-history .rep-legacy-activity-card').count()!==2)
              throw Error('Representative history first cursor page did not render');
            await page.getByRole('button',{name:'عرض تقارير أقدم'}).click();
            await page.locator('.rep-legacy-report-history .rep-legacy-activity-card').nth(2).waitFor();
            await page.goto(url,{waitUntil:'domcontentloaded'});
            await page.locator('.rep-report-tabs.rep-legacy-tabs').waitFor();
            detailInteractions.push({role,section,viewport:viewportName,
              action:'original report controls with cursor-paginated history'});
          }
          if(role==='TEAM_MANAGER'&&section==='doctors'){
            const grade=page.locator('.manager-toolbar select[aria-label="التصنيف"]');
            if(await grade.count()!==1)throw Error('Manager class filter is missing');
            await grade.selectOption('A');
            if(await page.locator('.manager-active-filters button').count()!==1)
              throw Error('Manager active filter chip is missing');
            await page.locator('.manager-reset-filters').click();
            if(await grade.inputValue()!=='')
              throw Error('Manager reset failed to clear class filter');
            detailInteractions.push({role,section,viewport:viewportName,action:'grade filter/reset'});
          }
          if(role==='TEAM_MANAGER'&&section==='teams'){
            const cards=page.locator('.manager-v2-team-card');
            if(await cards.count()!==1)
              throw Error('Manager v2 teams cards did not render nonempty team');
            const card=cards.first();
            const copy=await card.innerText();
            for(const label of ['الاختصاصات','الأصناف','المندوبون','التغطية']){
              if(!copy.includes(label))
                throw Error('Manager v2 team card omitted: '+label);
            }
            await card.getByRole('button',{name:'تعديل الفريق'}).click();
            await page.getByRole('dialog',{name:'تعديل الفريق'}).waitFor();
            await page.keyboard.press('Escape');
            if(await page.getByRole('dialog',{name:'تعديل الفريق'}).count())
              throw Error('Manager v2 team edit dialog did not close');
            detailInteractions.push({role,section,viewport:viewportName,
              action:'nonempty team cards/edit'});
            await page.getByRole('button',{name:'+ إضافة فريق'}).click();
            const createTeam=page.getByRole('dialog',{name:'إضافة فريق'});
            await createTeam.waitFor({state:'visible'});
            await page.keyboard.press('Escape');
            if(await createTeam.count())throw Error('Manager team create dialog did not close');
            detailInteractions.push({role,section,viewport:viewportName,
              action:'manager team create / Escape'});
          }
          if(role==='COMPANY_ADMIN'&&section==='teams'){
            await page.locator('.company-v2-team-table tbody tr').first().waitFor({state:'visible'});
            const headings=(await page.locator('.company-v2-team-table th').allTextContents())
              .map(value=>value.trim());
            const expected=['الفريق','المحافظة','المدير الحالي','المندوبون','تغيير المدير'];
            if(expected.some((value,i)=>headings[i]!==value)||
               await page.locator('.company-v2-team-table tbody tr').count()!==1)
              throw Error('Company v2 team table failed nonempty fixture');
            const filter=page.locator('.teams-toolbar select');
            await filter.selectOption('حلب');
            if(await page.locator('.company-v2-team-table tbody tr').count()!==1)
              throw Error('Multi-city team disappeared from its first city filter');
            await filter.selectOption('دمشق');
            if(await page.locator('.company-v2-team-table tbody tr').count()!==1)
              throw Error('Multi-city team disappeared from its second city filter');
            const location=await page.locator('.company-v2-team-table tbody tr td').nth(1).innerText();
            if(!location.includes('دمشق')||!location.includes('حلب'))
              throw Error('Company team city column omitted assigned member locations');
            await filter.selectOption('all');
            await page.getByRole('button',{name:'تفاصيل السايكل'}).click();
            const cycle=page.locator('.manager-v2-team-cycle-panel');
            await cycle.getByText('د. هدى',{exact:true}).waitFor();
            await cycle.getByRole('button',{name:/غير مزار/}).click();
            await cycle.getByText('د. أحمد',{exact:true}).waitFor();
            if(await cycle.getByText('د. هدى',{exact:true}).count())throw Error('Cycle status leaked another doctor');
            await cycle.getByRole('button',{name:/ناقص التكرار/}).click();
            await cycle.getByText('2026-11-03',{exact:true}).waitFor();
            await cycle.locator('summary').click();
            await cycle.getByRole('checkbox',{name:'قلبية'}).uncheck();
            await cycle.getByText('د. هدى',{exact:true}).waitFor({state:'hidden'});
            await page.locator('.manager-v2-team-back').click();
            detailInteractions.push({role,section,viewport:viewportName,action:'team cycle status and specialty filters'});
            const controls=page.locator('.company-v2-team-table .company-v2-row-actions');
            const save=controls.getByRole('button',{name:'حفظ'});
            if(!await save.isDisabled())
              throw Error('Company manager Save must require choosing a manager');
            await controls.getByRole('combobox',{name:'تغيير مدير فريق دمشق'})
              .selectOption('fixture-manager-b');
            const request=page.waitForRequest(req=>
              req.url().endsWith('/api/teams/fixture-company-team/manager')&&
              req.method()==='PATCH');
            await save.click();
            const payload=(await request).postDataJSON();
            if(payload.managerId!=='fixture-manager-b'||
               JSON.stringify(payload.expectedManagerIds)!=='["fixture-manager"]')
              throw Error('Company manager assignment lost expected manager snapshot');
            detailInteractions.push({role,section,viewport:viewportName,
              action:'v2 inline manager replacement with optimistic concurrency'});
          }
          if(role==='COMPANY_ADMIN'&&section==='coverage'){
            const cards=page.locator('.company-area-coverage-card');
            await page.waitForFunction(()=>document.querySelectorAll('.company-area-coverage-card').length===3);
            const city=cards.filter({hasText:'منطقة المدينة'});
            if(await city.locator('.company-area-stat').count()!==6)
              throw Error('Company area breakdown omitted required statistics');
            const cityText=await city.innerText();
            if(!cityText.includes('المنجز')||!cityText.includes('المتبقي')||
                !cityText.includes('أطباء A ضمن التكليفات')||!cityText.includes('25%'))
              throw Error('Company area KPI breakdown differs from expected goals');
            if(await page.locator('.company-area-no-goal').count()!==1)
              throw Error('Unassigned area must not report zero coverage');
            const status=page.locator('.company-area-coverage-toolbar select');
            await status.selectOption('low');
            await page.waitForFunction(()=>document.querySelectorAll('.company-area-coverage-card').length===1);
            await status.selectOption('all');
            const search=page.locator('.company-area-coverage-toolbar input[type="search"]');
            await search.fill('منطقة المدينة');
            await page.waitForFunction(()=>document.querySelectorAll('.company-area-coverage-card').length===1);
            await page.locator('.company-area-teams-details summary').click();
            if(await page.locator('.company-area-team-row').count()!==2)
              throw Error('Company area detail omits assigned team rows');
            if(!page.url().endsWith('/company/areas'))throw Error('Coverage bookmark did not open areas');
            await search.fill('');
            await page.locator('.company-coverage-team-filter select').selectOption('two');
            await page.waitForFunction(()=>document.querySelectorAll('.company-area-coverage-card').length===1);
            await cards.locator('.company-area-teams-details summary').click();
            if(!((await cards.innerText()).includes('فريق باء'))||await cards.locator('.company-area-team-row').count()!==1)
              throw Error('Area totals included another team');
            await page.getByRole('button',{name:'إدارة المناطق ومجموعاتها'}).click();
            await page.getByRole('heading',{name:'إدارة المناطق وتفاصيلها'}).waitFor();
            await page.getByRole('button',{name:'تغطية المناطق'}).click();
            await cards.first().waitFor();
            if(await cards.count()!==1)throw Error('Area team selection lost');
            detailInteractions.push({role,section,viewport:viewportName,
              action:'per-area statistics, goal-free areas, team breakdown and filters'});
          }
          if(role==='COMPANY_ADMIN'&&section==='cycles'){
            await page.locator('#company-cycle-editor summary').click();
            await page.locator('input[name="cycleStart"]').fill('2026-12-10');
            await page.locator('input[name="cycleEnd"]').fill('2026-11-01');
            await page.locator('#company-cycle-form button[type="submit"]').click();
            const error=page.getByText('تاريخ بداية السايكل يجب أن يكون قبل تاريخ النهاية.');
            await error.waitFor();
            const links=page.locator('.company-cycle-quick-nav a');
            if(await links.count()!==3)
              throw Error('Company cycle navigation is incomplete');
            const validTargets=await links.evaluateAll(items=>items.every(link=>
              Boolean(document.getElementById(link.getAttribute('href').slice(1)))));
            if(!validTargets)throw Error('Company cycle nav contains an invalid target');
            detailInteractions.push({role,section,viewport:viewportName,action:'cycle validation and section links'});
          }
          if(role==='COMPANY_ADMIN'&&section==='settings'){
            if(await page.locator('input[name="annualLeaveBalance"]').count()!==1||
               await page.locator('input[name="targetACoverage"]').count()!==1)
              throw Error('Company general settings are missing');
            detailInteractions.push({role,section,viewport:viewportName,action:'general settings fields'});
          }
          if(role==='COMPANY_ADMIN'&&['doctors','pharmacies','hospitals'].includes(section)){
            const directory=page.locator('.company-manager-parity');
            const input=directory.locator('.manager-toolbar .search');
            const first=directory.locator('tbody tr').filter({hasText:'جهة أولى'});
            await first.waitFor();
            if(!(await first.innerText()).includes('75%'))
              throw Error('Company all-team coverage is missing');
            const headings=await directory.locator('thead th').allTextContents();
            if(headings.length!==8||headings[6]!=='نسبة التغطية')
              throw Error('Manager medical columns are missing');
            await directory.getByLabel('فلترة الفريق').selectOption('medical-team-a');
            await directory.locator('tbody tr').filter({hasText:'جهة ثانية'}).waitFor({state:'hidden'});
            if(!(await first.innerText()).includes('75%'))
              throw Error('Selecting a team changed company-wide coverage');
            await directory.locator('.company-data-reset').click();
            await directory.getByLabel('حالة المتابعة').selectOption('attention');
            await first.waitFor({state:'hidden'});
            await directory.locator('tbody tr').filter({hasText:'جهة ثانية'}).waitFor();
            await directory.locator('.company-data-reset').click();
            const archived=directory.locator('tbody tr').filter({hasText:'جهة مؤرشفة'});
            if(await archived.count())throw Error('Archived row is visible by default');
            await directory.getByLabel('عرض المؤرشفين').check();
            await archived.waitFor();
            await directory.getByLabel('عرض المؤرشفين').uncheck();
            await archived.waitFor({state:'hidden'});
            if(section==='doctors'){
              const group=directory.locator('.manager-medical-specialty-heading button').filter({hasText:'قلبية'});
              await group.click();await first.waitFor({state:'hidden'});
              await group.click();await first.waitFor();
              await directory.locator('.manager-specialty-chooser summary').click();
              const option=directory.locator('.manager-specialty-choice').filter({hasText:'قلبية'}).getByRole('checkbox');
              await option.uncheck();await first.waitFor({state:'hidden'});
              await option.check();await first.waitFor();
              await directory.locator('.manager-specialty-chooser summary').click();
            }
            await input.fill('اختبار');
            if(!await directory.locator('.company-data-reset').isVisible())
              throw Error('Company data reset is missing');
            await directory.locator('.company-data-reset').click();
            if(await input.inputValue()!=='')throw Error('Company data reset did not clear search');
            const singular=section==='doctors'?'طبيب':section==='pharmacies'?'صيدلية':'مشفى';
            await directory.getByRole('button',{name:'+ إضافة '+singular}).click();
            const add=page.getByRole('dialog',{name:'إضافة '+singular});
            await add.waitFor();await page.keyboard.press('Escape');
            await add.waitFor({state:'hidden'});
            await first.getByRole('button',{name:'التفاصيل'}).click();
            const details=page.getByRole('dialog',{name:'جهة أولى'});
            await details.waitFor();await details.getByRole('button',{name:'تعديل البيانات'}).click();
            const edit=page.getByRole('dialog',{name:'تعديل بيانات جهة أولى'});
            await edit.waitFor();
            if(!await edit.getByRole('button',{name:/أرشفة/}).count())
              throw Error('Company archive permission disappeared from edit dialog');
            await page.keyboard.press('Escape');
            detailInteractions.push({role,section,viewport:viewportName,
              action:'company medical columns, all-team stats, filters, archive visibility and dialogs'});
          }
          if(role==='COMPANY_ADMIN'&&section==='products'){
            const panel=page.locator('.company-manager-parity');
            const operation=panel.getByLabel('العملية');
            await operation.waitFor();
            const choices=await operation.locator('option').evaluateAll(options=>options.map(option=>option.value));
            if(choices.join(',')!=='receive,to-team')
              throw Error('Company sample distribution chain changed');
            await operation.selectOption('to-team');
            await panel.getByLabel('الفريق المستلم (مدير الفريق)').waitFor();
            if(await panel.getByLabel('المندوب المستلم').count())
              throw Error('Company must not distribute directly to representatives');
            await page.goto(origin+'/company/settings?tab=stock',{waitUntil:'domcontentloaded'});
            await page.waitForURL('**/company/products');
            detailInteractions.push({role,section,viewport:viewportName,
              action:'standalone company samples and preserved distribution permissions'});
          }
          if(role==='COMPANY_ADMIN'&&section==='frequency'){
            const plan=page.locator('.manager-donut strong');
            await plan.getByText('50%',{exact:true}).waitFor();
            await page.locator('.manager-analytics-period-toolbar').getByLabel('الفريق').selectOption('one');
            await plan.getByText('33%',{exact:true}).waitFor();
            await Promise.all([
              page.waitForRequest(req=>req.url().includes('visit-distribution?period=month')&&req.url().includes('teamId=one')),
              page.locator('.manager-analytics-period-toolbar').getByLabel('الفترة').selectOption('month')
            ]);
            await page.locator('.manager-analytics-period-toolbar').getByLabel('الفريق').selectOption('');
            await plan.getByText('50%',{exact:true}).waitFor();
            detailInteractions.push({role,section,viewport:viewportName,action:'company and team analytics'});
          }
          if(['COMPANY_ADMIN','TEAM_MANAGER'].includes(role)&&section==='reports'){
            await page.getByRole('button',{name:'مراجعة التقرير'}).click();
            const dialog=page.getByRole('dialog',{name:'مراجعة تقرير الزيارات'});
            await dialog.getByText('د. هدى').waitFor();
            if(await dialog.evaluate(el=>el.scrollWidth>el.clientWidth+1))throw Error('Report dialog overflows');
            await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
            await page.locator('.report-export-row summary').click();
            await page.getByLabel('الزيارات من').waitFor();
            if(role==='COMPANY_ADMIN'){
              await page.getByRole('button',{name:'تقارير الأداء والتغطية'}).click();
              await page.locator('.report-card').first().waitFor();
            }
            detailInteractions.push({role,section,viewport:viewportName,action:'report review and period controls'});
          }
          if(['COMPANY_ADMIN','TEAM_MANAGER'].includes(role)&&section==='leaves'){
            await page.locator('.manager-leave-actions .approve').waitFor();
            if((await page.locator('.manager-leave-actions').evaluate(el=>getComputedStyle(el).display))!=='flex')
              throw Error('Leave review actions lost their layout');
            detailInteractions.push({role,section,viewport:viewportName,action:'leave review controls'});
          }
          if(role==='PRODUCT_MANAGER'){
            if(await page.locator('.sidebar nav .theme-icon').count()!==2)throw Error('Missing product icons');
            if(section==='dashboard'){
              await page.getByRole('button',{name:'تعديل',exact:true}).click();
              const form=page.locator('.notes-composer');
              if(await form.locator('select').last().inputValue()!=='one')throw Error('Note recipient changed');
              await form.locator('textarea').fill('ملاحظة معدلة');
              const request=page.waitForRequest(req=>req.method()==='PATCH'&&req.url().endsWith('/notes/out'));
              await form.locator('button[type=submit]').click();
              const payload=(await request).postDataJSON();
              if(payload.targetId!=='one'||payload.body!=='ملاحظة معدلة')throw Error('Incorrect note payload');
            }else{
              await page.getByText('طلب عينات إضافية').waitFor();
              if(await page.locator('.notes-composer,.note-actions').count())throw Error('Inbox must be read only');
            }
            detailInteractions.push({role,section,viewport:viewportName,action:'product manager notes'});
          }
          if(['COMPANY_ADMIN','TEAM_MANAGER','PRODUCT_MANAGER'].includes(role)&&
             ['leaves','reports','frequency','inbox'].includes(section)&&
             await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1))
            throw Error('Management page wider than viewport');
          if(role==='SUPER_ADMIN'&&section==='companies'){
            const steps=await page.locator('.admin-v2-form-step').count();
            if(steps!==2)throw Error('Safe two-stage company creation UI missing');
            detailInteractions.push({role,section,viewport:viewportName,action:'company creation form'});
          }
        }catch(e){current.error=String(e?.message||e);}
        if(role==='COMPANY_ADMIN'&&['doctors','pharmacies','hospitals'].includes(section))
          await page.unroute(/\/api\/(?:areas|teams|specialties|provinces|doctors|pharmacies|hospitals|manager\/medical-stats)(?:\?|$)/);
        if(role==='COMPANY_ADMIN'&&section==='products')await page.unroute('**/api/sample-stock');
        if(role==='TEAM_MANAGER'&&section==='teams')
          await page.unroute('**/api/manager/assigned-teams');
        if(role==='COMPANY_ADMIN'&&section==='coverage'){
          for(const pattern of ['**/api/analytics/summary*','**/api/areas','**/api/users','**/api/teams'])
            await page.unroute(pattern);
        }
        if(role==='COMPANY_ADMIN'&&section==='teams'){
          await page.unroute('**/api/teams');
          await page.unroute('**/api/users');
          await page.unroute('**/api/areas');
          await page.unroute('**/api/company/reps**');
          await page.unroute('**/api/teams/fixture-company-team/manager');
        }
        current.pageErrors=pageErrors.splice(0);
        captures.push(current);
      }
      await context.close();
    }
  }
  const results={reference:'mandob-v2 feature/mandob-full-role-ui-parity',
    note:'Layout smoke checks with fixtures; not screenshot-diff or production proof.',
    captures,shellFailures,chromeFailures,detailInteractions};
  await fs.writeFile(path.join(output,'role-captures.json'),JSON.stringify(results,null,2));
  console.log('Screenshots:',captures.filter(c=>!c.error).length,'of',captures.length);
  console.log('Shell failures:',shellFailures.length);
  console.log('Representative mobile navigation failures:',chromeFailures.length);
  console.log('Page errors:',captures.filter(c=>c.error).length);
  console.log('Detailed interaction checks:',detailInteractions.length);
  if(chromeFailures.length)throw Error('Representative mobile navigation differs from v2: '+
    JSON.stringify(chromeFailures.slice(0,5)));
  if(shellFailures.length)throw Error('Reference sidebar shell metrics differ: '+
    JSON.stringify(shellFailures.slice(0,5)));
  if(captures.some(c=>c.error))throw Error('Some role screens did not render: '+
    JSON.stringify(captures.filter(c=>c.error).slice(0,5)));
}finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
}
