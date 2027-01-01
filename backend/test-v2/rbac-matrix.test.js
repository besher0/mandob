'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');

// Maintain an explicit executable permission matrix for every active v2 route.
// New routes must be added here, otherwise this test fails before issuing requests.
const matrix=[
  ['GET','/api/product-manager/targets','P'],
  ['GET','/api/product-manager/notes','P'],
  ['POST','/api/product-manager/notes','P'],
  ['PATCH','/api/product-manager/notes/:id','P'],
  ['DELETE','/api/product-manager/notes/:id','P'],
  ['GET','/api/product-manager/inbox','P'],
  ['PUT','/api/product-manager/inbox/:id/reply','P'],
  ['GET','/api/rep/product-manager-replies','R'],
  ['GET','/api/rep/product-manager-notes','R'],
  ['GET','/api/companies','S'],
  ['POST','/api/companies','S'],
  ['POST','/api/companies/:id/admins','S'],
  ['GET','/api/dashboard','AMR'],
  ['GET','/api/specialties','AMR'],
  ['POST','/api/specialties','A'],
  ['GET','/api/specialties/catalog','A'],
  ['PATCH','/api/specialties/:id','A'],
  ['GET','/api/teams','AM'],
  ['GET','/api/manager/assigned-teams','M'],
  ['POST','/api/manager/active-team','M'],
  ['POST','/api/manager/teams','M'],
  ['PATCH','/api/manager/team','M'],
  ['POST','/api/manager/reps','M'],
  ['PATCH','/api/manager/reps/:id','M'],
  ['POST','/api/manager/areas','M'],
  ['PATCH','/api/manager/areas/:id','M'],
  ['GET','/api/manager/team-weekly-activity','M'],
  ['GET','/api/manager/reps/:id/detail','M'],
  ['GET','/api/manager/reps/:id/v2-targets','M'],
  ['GET','/api/manager/areas/:id/performance','M'],
  ['GET','/api/manager/medical-stats','AM'],
  ['GET','/api/manager/visit-distribution','AM'],
  ['PATCH','/api/manager/medical/:kind/:id','M'],
  ['POST','/api/teams','A'],
  ['PATCH','/api/teams/:id','A'],
  ['PATCH','/api/teams/:id/instructions','AM'],
  ['PATCH','/api/teams/:id/manager','A'],
  ['GET','/api/company/reps','A'],
  ['GET','/api/users','AM'],
  ['POST','/api/users','A'],
  ['PATCH','/api/users/:id','A'],
  ['PATCH','/api/users/:id/manager-teams','A'],
  ['GET','/api/area-groups','AM'],
  ['POST','/api/area-groups','A'],
  ['GET','/api/reps/:repId/doctors','AMR'],
  ['GET','/api/weekly-visits-count','AMR'],
  ['GET','/api/areas','AMR'],
  ['GET','/api/provinces','A'],
  ['POST','/api/provinces','A'],
  ['POST','/api/areas','A'],
  ['PATCH','/api/areas/:id','A'],
  ['GET','/api/areas/:id/details','AM'],
  ['GET','/api/doctors','AMR'],
  ['POST','/api/doctors','AM'],
  ['POST','/api/doctors/import/preview','A'],
  ['POST','/api/doctors/import/commit','A'],
  ['PATCH','/api/doctors/:id','A'],
  ['PATCH','/api/doctors/:id/status','A'],
  ['GET','/api/pharmacies','AMR'],
  ['POST','/api/pharmacies','AM'],
  ['PATCH','/api/pharmacies/:id','A'],
  ['PATCH','/api/pharmacies/:id/status','A'],
  ['GET','/api/hospitals','AMR'],
  ['POST','/api/hospitals','AM'],
  ['PATCH','/api/hospitals/:id','A'],
  ['PATCH','/api/hospitals/:id/status','A'],
  ['GET','/api/products','AMR'],
  ['GET','/api/sample-stock','AMR'],
  ['POST','/api/sample-stock/receive','A'],
  ['POST','/api/sample-stock/to-team','A'],
  ['POST','/api/sample-stock/to-rep','M'],
  ['GET','/api/rep-plan','R'],
  ['GET','/api/rep-workspace-summary','R'],
  ['GET','/api/rep-report','R'],
  ['POST','/api/rep-reports','R'],
  ['GET','/api/rep-reports','AMR'],
  ['GET','/api/rep-reports/:id','AMR'],
  ['POST','/api/products','A'],
  ['PATCH','/api/products/:id','A'],
  ['GET','/api/reports/medical.xlsx','A'],
  ['GET','/api/reports/visits','AM'],
  ['GET','/api/reports/visits.xlsx','AM'],
  ['GET','/api/company/reps/:id/v2-targets','A'],
  ['GET','/api/company/reps/:id/detail','A'],
  ['GET','/api/company/teams/:id/cycle-details','A'],
  ['GET','/api/visits','AMR'],
  ['POST','/api/visits','R'],
  ['PATCH','/api/visits/:id','AM'],
  ['GET','/api/visits/:id/edit-options','AMR'],
  ['PATCH','/api/visits/:id/content','AMR'],
  ['DELETE','/api/visits/:id','A'],
  ['GET','/api/rep-leave-balance','R'],
  ['GET','/api/leaves','AMR'],
  ['POST','/api/leaves','R'],
  ['GET','/api/leaves/:id/attachment','AMR'],
  ['PATCH','/api/leaves/:id/status','AM'],
  ['GET','/api/company/cycles','A'],
  ['GET','/api/settings','AMR'],
  ['PATCH','/api/settings','A'],
  ['GET','/api/doctor-goals','A'],
  ['PUT','/api/doctor-goals','A'],
  ['GET','/api/analytics/frequency.xlsx','AMR'],
  ['GET','/api/analytics/frequency','AMR'],
  ['GET','/api/analytics/summary','AMR'],
  ['GET','/api/analytics/area-coverage','AMR'],
  ['GET','/api/analytics/product-performance','R'],
  ['GET','/api/analytics/product-performance/:id','R'],
  ['GET','/api/analytics/cycles','R'],
  ['GET','/api/analytics/rep-overview','R']
];

test('v2 API route inventory and role/tenant authorization matrix',{
  skip:process.env.RUN_DB_TESTS!=='1',timeout:180000
},async()=>{
  const {readRouteSources}=require('./route-sources');
  const stockRoutes=fs.readFileSync(path.join(__dirname,'../src/sample-stock-service.js'),'utf8');
  const registered=new Set([...(readRouteSources()+'\n'+stockRoutes).matchAll(/route\('(get|post|patch|put|delete)','(\/api\/[^']+)'/g)]
    .map(match=>match[1].toUpperCase()+' '+match[2]));
  for(const kind of ['doctors','pharmacies','hospitals'])
    registered.add('PATCH /api/'+kind+'/:id');
  registered.add('POST /api/doctors/import/preview');
  assert.deepEqual([...registered].sort(),
    matrix.map(([method,url])=>method+' '+url).sort(),
    'New/removed API routes require an explicit role-matrix review');

  const {app}=require('../src/app');
  const {prisma,hashPassword}=require('../src/auth');
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const seed=randomUUID().slice(0,8),password='RbacMatrixPassword!2026';
  const companyIds=[],globalUserIds=[];
  async function call(url,method='GET',body=null,cookie=null){
    const headers={};
    if(cookie)headers.Cookie=cookie;
    if(method!=='GET'){
      headers.Origin='http://localhost:5173';
      headers['Content-Type']='application/json';
    }
    const response=await fetch(base+url,{method,headers,
      body:method==='GET'?undefined:JSON.stringify(body??{})});
    const bytes=Buffer.from(await response.arrayBuffer());
    let data=null;
    if((response.headers.get('content-type')||'').includes('application/json'))
      data=JSON.parse(bytes.toString('utf8'));
    return {status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0]};
  }
  try{
    const [ca,cb]=await Promise.all([
      prisma.company.create({data:{name:'RBAC-A-'+seed,settings:{create:{}}}}),
      prisma.company.create({data:{name:'RBAC-B-'+seed,settings:{create:{}}}})
    ]);
    companyIds.push(ca.id,cb.id);
    const teamA=await prisma.team.create({data:{companyId:ca.id,
      name:'Visible team '+seed,specialties:{create:[{specialty:'Cardiology'}]}}});
    const teamOther=await prisma.team.create({data:{companyId:ca.id,name:'Other team '+seed}});
    const foreignTeam=await prisma.team.create({data:{companyId:cb.id,name:'Foreign team '+seed}});
    const shared=await prisma.areaGroup.create({data:{companyId:ca.id,name:'Shared '+seed}});
    const privateGroup=await prisma.areaGroup.create({data:{companyId:ca.id,name:'Private '+seed}});
    const foreignGroup=await prisma.areaGroup.create({data:{companyId:cb.id,name:'Foreign '+seed}});
    const a1=await prisma.area.create({data:{companyId:ca.id,groupId:shared.id,name:'Visible area '+seed}});
    const a2=await prisma.area.create({data:{companyId:ca.id,groupId:shared.id,name:'Other area '+seed}});
    const a3=await prisma.area.create({data:{companyId:ca.id,groupId:privateGroup.id,name:'Private area '+seed}});
    const b1=await prisma.area.create({data:{companyId:cb.id,groupId:foreignGroup.id,name:'Foreign area '+seed}});
    const doctor=await prisma.doctor.create({data:{companyId:ca.id,areaId:a1.id,
      name:'Visible doctor '+seed,specialty:'Cardiology'}});
    const otherDoctor=await prisma.doctor.create({data:{companyId:ca.id,areaId:a2.id,
      name:'Other doctor '+seed,specialty:'Cardiology'}});
    const foreignDoctor=await prisma.doctor.create({data:{companyId:cb.id,areaId:b1.id,
      name:'Foreign doctor '+seed,specialty:'Cardiology'}});
    const archivedDoctor=await prisma.doctor.create({data:{companyId:ca.id,areaId:a1.id,
      name:'Archived doctor '+seed,specialty:'Cardiology',active:false}});
    await prisma.pharmacy.create({data:{companyId:ca.id,areaId:a1.id,name:'Visible pharmacy '+seed}});
    const archivedPharmacy=await prisma.pharmacy.create({data:{companyId:ca.id,areaId:a1.id,
      name:'Archived pharmacy '+seed,active:false}});
    await prisma.pharmacy.create({data:{companyId:ca.id,areaId:a2.id,name:'Other pharmacy '+seed}});
    await prisma.hospital.create({data:{companyId:ca.id,areaId:a1.id,name:'Visible hospital '+seed}});
    const archivedHospital=await prisma.hospital.create({data:{companyId:ca.id,areaId:a1.id,
      name:'Archived hospital '+seed,active:false}});
    await prisma.hospital.create({data:{companyId:ca.id,areaId:a2.id,name:'Other hospital '+seed}});
    const root=await prisma.user.create({data:{name:'Root',role:'SUPER_ADMIN',
      username:'rbac-root-'+seed,passwordHash:hashPassword(password)}});
    globalUserIds.push(root.id);
    const admin=await prisma.user.create({data:{name:'Company admin',role:'COMPANY_ADMIN',
      companyId:ca.id,username:'rbac-admin-'+seed,passwordHash:hashPassword(password)}});
    const foreignAdmin=await prisma.user.create({data:{name:'Foreign admin',role:'COMPANY_ADMIN',
      companyId:cb.id,username:'rbac-foreign-'+seed,passwordHash:hashPassword(password)}});
    const manager=await prisma.user.create({data:{name:'Manager',role:'TEAM_MANAGER',
      companyId:ca.id,teamId:teamA.id,username:'rbac-manager-'+seed,passwordHash:hashPassword(password)}});
    const rep=await prisma.user.create({data:{name:'Representative',role:'REP',
      companyId:ca.id,teamId:teamA.id,username:'rbac-rep-'+seed,passwordHash:hashPassword(password)}});
    const otherRep=await prisma.user.create({data:{name:'Other representative',role:'REP',
      companyId:ca.id,teamId:teamOther.id,username:'rbac-other-'+seed,passwordHash:hashPassword(password)}});
    await prisma.repArea.createMany({data:[
      {repId:rep.id,areaId:a1.id},{repId:otherRep.id,areaId:a2.id},
      // A TEAM_MANAGER may have a legacy RepArea row: it must not grant
      // visibility that belongs only to assigned REP accounts.
      {repId:manager.id,areaId:a3.id}
    ]});
    const pm=await prisma.user.create({data:{name:'Product manager',role:'PRODUCT_MANAGER',companyId:ca.id,username:'rbac-pm-'+seed,passwordHash:hashPassword(password)}});
    const users={S:root,A:admin,M:manager,R:rep,P:pm};
    const cookies={};
    for(const [role,user] of Object.entries(users)){
      const login=await call('/api/login','POST',{username:user.username,password});
      assert.equal(login.status,200,'Login failed for '+role);
      cookies[role]=login.cookie;
      assert.ok(cookies[role]);
    }
    const loginB=await call('/api/login','POST',{username:foreignAdmin.username,password});
    assert.equal(loginB.status,200);

    function resolveUrl(url){
      let result=url.replace('/company/reps/:id/','/company/reps/'+rep.id+'/').replace('/company/teams/:id/','/company/teams/'+teamA.id+'/').replace('/companies/:id/', '/companies/'+ca.id+'/')
        .replace('/manager/medical/:kind/:id','/manager/medical/doctors/'+doctor.id)
        .replace('/manager/reps/:id','/manager/reps/'+rep.id)
        .replace('/manager/areas/:id','/manager/areas/'+a1.id)
        .replace('/teams/:id','/teams/'+teamA.id)
        .replace('/users/:id','/users/'+rep.id)
        .replace('/areas/:id','/areas/'+a1.id)
        .replace('/doctors/:id','/doctors/'+doctor.id)
        .replace('/pharmacies/:id','/pharmacies/'+randomUUID())
        .replace('/hospitals/:id','/hospitals/'+randomUUID())
         .replace('/product-manager/inbox/:id','/product-manager/inbox/'+randomUUID())
        .replace('/product-manager/notes/:id','/product-manager/notes/'+randomUUID())
        .replace('/visits/:id','/visits/'+randomUUID())
        .replace('/leaves/:id','/leaves/'+randomUUID())
        .replace('/rep-reports/:id','/rep-reports/'+randomUUID())
        .replace('/reps/:repId','/reps/'+rep.id);
      if(result==='/api/weekly-visits-count')result+='?repId='+rep.id;
      if(result==='/api/manager/medical-stats')result+='?kind=doctors&entityId='+doctor.id;
      return result;
    }
    let checks=0;
    for(const [method,pattern,allowed] of matrix){
      const url=resolveUrl(pattern);
      const anonymous=await call(url,method);
      assert.equal(anonymous.status,401,
        'Unauthenticated '+method+' '+pattern+' returned '+anonymous.status);
      checks++;
      for(const role of ['S','A','M','R','P']){
        // Force validation failure for optional PATCH payloads so this matrix
        // stays read-only even for roles authorized to edit user/settings data.
        const payload=method==='PATCH'&&pattern==='/api/users/:id'?{name:null}:
          method==='PATCH'&&pattern==='/api/settings'?{frequencyA:null}:{};
        const result=await call(url,method,payload,cookies[role]);
        if(allowed.includes(role)) {
          assert.notEqual(result.status,403,
            role+' allowed by matrix but denied '+method+' '+pattern);
          assert.notEqual(result.status,401,
            role+' authenticated but rejected '+method+' '+pattern);
          assert.ok(result.status<500,
            role+' '+method+' '+pattern+' produced server error '+result.status);
        } else {
          assert.equal(result.status,403,
            role+' should be forbidden '+method+' '+pattern+
            ', actual '+result.status+': '+JSON.stringify(result.data));
        }
        checks++;
      }
    }
    assert.equal(checks,matrix.length*6);
    // Company medical catalog must return both active and archived records.
    // This protects the pharmacy/hospital pages from accidental API regressions.
    for(const kind of ['pharmacies','hospitals']){
      const active=await call('/api/'+kind+'?limit=100','GET',null,cookies.A);
      assert.equal(active.status,200,JSON.stringify(active.data));
      assert.ok(active.data.some(row=>row.name.startsWith('Visible '+(kind==='pharmacies'?'pharmacy':'hospital'))),
        'Company admin must see existing active '+kind);
      const all=await call('/api/'+kind+'?includeArchived=true&limit=100','GET',null,cookies.A);
      assert.equal(all.status,200,JSON.stringify(all.data));
      assert.ok(all.data.some(row=>row.active===false),
        'Company admin must see archived '+kind+' when requested');
      assert.ok(all.data.every(row=>row.companyId===ca.id),
        'Medical catalog must not leak cross-company '+kind);
      assert.equal((await call('/api/'+kind+'?includeArchived=true','GET',null,cookies.M)).status,403);
    }

    // Bounded company-only representative directory: search, paging and roles.
    const repsPage=await call('/api/company/reps?limit=1&offset=0','GET',null,cookies.A);
    assert.equal(repsPage.status,200,JSON.stringify(repsPage.data));
    assert.equal(repsPage.data.items.length,1);
    assert.ok(repsPage.data.total>=2);
    assert.equal(repsPage.data.hasMore,true);
    const secondPage=await call('/api/company/reps?limit=1&offset=1','GET',null,cookies.A);
    assert.equal(secondPage.status,200);
    assert.notEqual(repsPage.data.items[0].id,secondPage.data.items[0].id);
    assert.equal((await call('/api/company/reps?q=rbac-rep-'+seed,'GET',null,cookies.A))
      .data.items.some(row=>row.id===rep.id),true);
    assert.equal((await call('/api/company/reps?limit=501','GET',null,cookies.A)).status,400);
    assert.equal((await call('/api/company/reps','GET',null,cookies.M)).status,403);
    assert.equal((await call('/api/company/reps','GET',null,loginB.cookie))
      .data.items.some(row=>row.id===rep.id),false);

    // Province-first organization: enforce tenancy, nested groups and backward
    // compatibility with existing area/visit links.
    const provinceCreated=await call('/api/provinces','POST',
      {name:'Province '+seed},cookies.A);
    assert.equal(provinceCreated.status,201,JSON.stringify(provinceCreated.data));
    const provinceId=provinceCreated.data.id;
    assert.equal((await call('/api/provinces','POST',
      {name:'Province '+seed},cookies.A)).status,409,
      'Duplicate company province should not be created');
    assert.equal((await call('/api/provinces','POST',
      {name:'Denied '+seed},cookies.M)).status,403);
    const nestedGroup=await call('/api/area-groups','POST',
      {name:'Province group '+seed,provinceId},cookies.A);
    assert.equal(nestedGroup.status,201,JSON.stringify(nestedGroup.data));
    assert.equal(nestedGroup.data.provinceId,provinceId);
    const linkedArea=await call('/api/areas','POST',
      {name:'Province area '+seed,provinceId,groupId:nestedGroup.data.id},cookies.A);
    assert.equal(linkedArea.status,201,JSON.stringify(linkedArea.data));
    assert.equal(linkedArea.data.provinceId,provinceId);
    const ownProvinceList=await call('/api/provinces','GET',null,cookies.A);
    assert.equal(ownProvinceList.status,200);
    assert.equal(ownProvinceList.data.find(p=>p.id===provinceId)?._count.areas,1);
    const foreignProvinceList=await call('/api/provinces','GET',null,loginB.cookie);
    assert.equal(foreignProvinceList.status,200);
    assert.equal(foreignProvinceList.data.some(p=>p.id===provinceId),false,
      'No province may leak across tenants');
    assert.equal((await call('/api/areas','POST',{
      name:'Cross-company province '+seed,provinceId
    },loginB.cookie)).status,400);
    const provinceTwo=await call('/api/provinces','POST',
      {name:'Second province '+seed},cookies.A);
    assert.equal(provinceTwo.status,201);
    assert.equal((await call('/api/areas','POST',{
      name:'Wrong group '+seed,provinceId:provinceTwo.data.id,
      groupId:nestedGroup.data.id
    },cookies.A)).status,400,'A province group cannot be assigned across provinces');
    assert.equal((await call('/api/areas/'+linkedArea.data.id,'PATCH',{
      provinceId:provinceTwo.data.id
    },cookies.A)).status,400,'Changing province must preserve group integrity');
    // Legacy Area.city updates still synchronize the new province catalog.
    const legacyCity='Legacy city '+seed;
    const legacyArea=await call('/api/areas','POST',
      {name:'Legacy city area '+seed,city:legacyCity},cookies.A);
    assert.equal(legacyArea.status,201);
    assert.ok(legacyArea.data.provinceId);
    assert.equal((await call('/api/provinces','GET',null,cookies.A)).data
      .some(p=>p.id===legacyArea.data.provinceId&&p.name===legacyCity),true);
    // Company team creation requires explicit province ownership and enforces tenancy.
    const newCompanyTeam=await call('/api/teams','POST',{
      name:'Province team '+seed,provinceId,specialties:[],productIds:[]
    },cookies.A);
    assert.equal(newCompanyTeam.status,201,JSON.stringify(newCompanyTeam.data));
    assert.equal(newCompanyTeam.data.provinceId,provinceId);
    assert.equal(newCompanyTeam.data.province?.name,'Province '+seed);
    const otherProvinceTeam=await call('/api/teams','POST',{
      name:'Foreign province attempt '+seed,provinceId,specialties:[],productIds:[]
    },loginB.cookie);
    assert.equal(otherProvinceTeam.status,400,'Cross-company team province must be rejected');
    const changeTeamProvince=await call('/api/teams/'+newCompanyTeam.data.id,'PATCH',{
      provinceId:provinceTwo.data.id
    },cookies.A);
    assert.equal(changeTeamProvince.status,200,JSON.stringify(changeTeamProvince.data));
    assert.equal(changeTeamProvince.data.provinceId,provinceTwo.data.id);
    const companyTeamList=await call('/api/teams','GET',null,cookies.A);
    assert.equal(companyTeamList.status,200);
    assert.equal(companyTeamList.data.find(t=>t.id===newCompanyTeam.data.id)?.province?.name,
      'Second province '+seed);
    assert.equal((await call('/api/teams/'+newCompanyTeam.data.id,'PATCH',{
      provinceId:randomUUID()
    },cookies.A)).status,400);
    // Company UI compatibility: the legacy manager form can include provinceId.
    // It is validated against assigned teams, not persisted as manager territory.
    const managerInput={name:'Province manager '+seed,
      username:'province_mgr_'+seed.replace(/[^a-zA-Z0-9]/g,'').slice(0,24),
      password,role:'TEAM_MANAGER',teamIds:[newCompanyTeam.data.id],areaIds:[]};
    const rejectedManager=await call('/api/users','POST',{
      ...managerInput,provinceId
    },cookies.A);
    assert.equal(rejectedManager.status,400,
      'Manager province must match the assigned team province');
    const foreignManagerProvince=await call('/api/users','POST',{
      ...managerInput,provinceId:randomUUID()
    },cookies.A);
    assert.equal(foreignManagerProvince.status,400,
      'Manager province must belong to the company');
    const createdProvinceManager=await call('/api/users','POST',{
      ...managerInput,provinceId:provinceTwo.data.id
    },cookies.A);
    assert.equal(createdProvinceManager.status,201,
      JSON.stringify(createdProvinceManager.data));
    assert.equal(await prisma.managerTeamAssignment.count({where:{
      managerId:createdProvinceManager.data.user.id,teamId:newCompanyTeam.data.id
    }}),1);
    // Team-manager creation is tenant-scoped, audited and grants membership
    // only to the creating manager. The current active team must not change.
    const newTeamName='Managed team '+seed;
    const createdTeam=await call('/api/manager/teams','POST',{
      name:newTeamName,specialties:['Cardiology'],productIds:[]
    },cookies.M);
    assert.equal(createdTeam.status,201,JSON.stringify(createdTeam.data));
    assert.equal(createdTeam.data.companyId,ca.id);
    const assignment=await prisma.managerTeamAssignment.findUnique({
      where:{managerId_teamId:{managerId:manager.id,teamId:createdTeam.data.id}}
    });
    assert.ok(assignment,'Creating manager must be assigned to new team');
    const assignedTeamsAfter=await call('/api/manager/assigned-teams','GET',null,cookies.M);
    assert.equal(assignedTeamsAfter.status,200);
    assert.equal(assignedTeamsAfter.data.activeTeamId,teamA.id,
      'Creating a team must not silently switch active team or visit history');
    assert.equal(assignedTeamsAfter.data.teams.some(t=>t.id===createdTeam.data.id),true);
    assert.equal((await call('/api/manager/teams','POST',{
      name:'Blocked',productIds:[foreignDoctor.id]
    },cookies.M)).status,400,'Unowned product IDs must be rejected');
    assert.equal((await call('/api/manager/teams','POST',{
      name:'Other denied'
    },loginB.cookie)).status,403);

    // Persist a server-calculated snapshot, then enforce company/team/rep access.
    const submission=await call('/api/rep-reports','POST',
      {from:'2026-11-01',to:'2026-11-17'},cookies.R);
    assert.equal(submission.status,201,JSON.stringify(submission.data));
    assert.ok(submission.data.id);
    const owned=await call('/api/rep-reports/'+submission.data.id,'GET',null,cookies.R);
    assert.equal(owned.status,200);
    assert.equal(owned.data.snapshot.tours,0);
    assert.equal(owned.data.snapshot.totalTargets,0);
    const repReportListing=await call('/api/rep-reports','GET',null,cookies.R);
    const reportItem=repReportListing.data.find(row=>row.id===submission.data.id);
    assert.ok(reportItem,'Submitted report is present in the representative list');
    assert.equal(reportItem.totalTargets,0);
    assert.equal(reportItem.tours,0);
    assert.equal((await call('/api/rep-reports','GET',null,cookies.M)).data
      .some(report=>report.id===submission.data.id),true);
    assert.equal((await call('/api/rep-reports/'+submission.data.id,'GET',null,cookies.M)).status,200);
    assert.equal((await call('/api/rep-reports/'+submission.data.id,'GET',null,cookies.A)).status,200);
    assert.equal((await call('/api/rep-reports/'+submission.data.id,'GET',null,loginB.cookie)).status,404);
    const otherLogin=await call('/api/login','POST',{username:otherRep.username,password});
    assert.equal(otherLogin.status,200);
    assert.equal((await call('/api/rep-reports/'+submission.data.id,'GET',null,otherLogin.cookie)).status,404);
    assert.equal((await call('/api/rep-reports','GET',null,otherLogin.cookie)).data.length,0);
    assert.equal((await call('/api/me','GET',null,cookies.R)).status,200);
    assert.equal((await call('/api/me')).status,401);


    // Live feature parity: manager notes and product priority must reach the
    // representative's read-only plan, without weakening company isolation.
    const teamNote='Follow assigned cardiologists first '+seed;
    const instructionUpdate=await call('/api/teams/'+teamA.id+'/instructions','PATCH',
      {managerInstructions:teamNote},cookies.M);
    assert.equal(instructionUpdate.status,200,JSON.stringify(instructionUpdate.data));
    assert.equal(instructionUpdate.data.managerInstructions,teamNote);
    assert.equal((await call('/api/teams/'+teamOther.id+'/instructions','PATCH',
      {managerInstructions:'unauthorized'},cookies.M)).status,403);
    assert.equal((await call('/api/teams/'+teamA.id+'/instructions','PATCH',
      {},cookies.M)).status,400,
      'Missing note field must not erase the existing note');
    const coverageSettings=await call('/api/settings','PATCH',
      {targetACoverage:85,managerInstructions:'Company fallback'},cookies.A);
    assert.equal(coverageSettings.status,200,JSON.stringify(coverageSettings.data));
    const newProduct=await call('/api/products','POST',{
      name:'Priority item '+seed,activeIngredient:'Active ingredient',
      priority:'PRIMARY',targetSpecialties:['Cardiology','Internal medicine']
    },cookies.A);
    assert.equal(newProduct.status,201,JSON.stringify(newProduct.data));
    await prisma.teamProduct.create({data:{teamId:teamA.id,productId:newProduct.data.id}});
    const planResponse=await call('/api/rep-plan','GET',null,cookies.R);
    assert.equal(planResponse.status,200,JSON.stringify(planResponse.data));
    assert.equal(planResponse.data.managerInstructions,teamNote);
    assert.equal(planResponse.data.targetACoverage,85);
    assert.deepEqual(planResponse.data.products.map(item=>[
      item.id,item.priority,item.targetSpecialties
    ]),[[newProduct.data.id,'PRIMARY',['Cardiology','Internal medicine']]]);
    assert.equal((await call('/api/products/'+newProduct.data.id,'PATCH',
      {priority:'SECONDARY'},cookies.R)).status,403);
    assert.equal((await call('/api/products/'+newProduct.data.id,'PATCH',
      {priority:'SECONDARY'},cookies.A)).status,200);

    // Leave attachments are private bytes and must be invisible to other
    // teams, tenants and unauthenticated visitors.
    const medicalPdf=Buffer.from('%PDF-1.7\\nMedical leave document\\n','utf8');
    const attachedLeave=await call('/api/leaves','POST',{
      type:'مرضية',fromDate:'2026-11-21',toDate:'2026-11-22',
      reason:'Medical appointment',
      attachment:{fileName:'doctor-note.pdf',mimeType:'application/pdf',
        base64:medicalPdf.toString('base64')}
    },cookies.R);
    assert.equal(attachedLeave.status,201,JSON.stringify(attachedLeave.data));
    const attachmentPath='/api/leaves/'+attachedLeave.data.id+'/attachment';
    const attachmentsList=await call('/api/leaves','GET',null,cookies.R);
    assert.equal(attachmentsList.status,200);
    assert.equal(attachmentsList.data.find(row=>row.id===attachedLeave.data.id)
      ?.attachment?.fileName,'doctor-note.pdf');
    for(const cookie of [cookies.R,cookies.M,cookies.A]){
      const response=await fetch(base+attachmentPath,{headers:{Cookie:cookie}});
      assert.equal(response.status,200,'Authorized role did not receive attachment');
      assert.equal(response.headers.get('content-type'),'application/pdf');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),medicalPdf);
    }
    assert.equal((await call(attachmentPath,'GET')).status,401);
    assert.equal((await call(attachmentPath,'GET',null,otherLogin.cookie)).status,404);
    assert.equal((await call(attachmentPath,'GET',null,loginB.cookie)).status,404);
    assert.equal((await call(attachmentPath,'GET',null,cookies.S)).status,403);

    const managerGroups=await call('/api/area-groups','GET',null,cookies.M);
    assert.equal(managerGroups.status,200);
    assert.deepEqual(managerGroups.data.map(g=>g.id),[shared.id]);
    assert.equal(managerGroups.data[0]._count.areas,1,
      'Team manager must see only their one assigned REP area, not 2 company areas');
    const adminGroups=await call('/api/area-groups','GET',null,cookies.A);
    assert.equal(adminGroups.status,200);
    assert.equal(adminGroups.data.find(g=>g.id===shared.id)._count.areas,2);
    assert.equal(adminGroups.data.some(g=>g.id===privateGroup.id),true);
    assert.equal(adminGroups.data.some(g=>g.id===foreignGroup.id),false);
    const foreignGroups=await call('/api/area-groups','GET',null,loginB.cookie);
    assert.deepEqual(foreignGroups.data.map(g=>g.id),[foreignGroup.id]);
    assert.equal((await call('/api/area-groups','GET',null,cookies.R)).status,403);

    const visibleAreas=await call('/api/areas','GET',null,cookies.M);
    assert.deepEqual(visibleAreas.data.map(area=>area.id),[a1.id]);
    // V2 representative details remain restricted to the active team:
    // the same current doctor eligibility, never another representative's data.
    const detailV2=await call('/api/manager/reps/'+rep.id+'/v2-targets','GET',
      null,cookies.M);
    assert.equal(detailV2.status,200,JSON.stringify(detailV2.data));
    assert.equal(detailV2.data.doctorTargets.some(t=>t.id===doctor.id),true);
    assert.equal(detailV2.data.doctorTargets.some(t=>t.id===archivedDoctor.id),false);
    assert.equal(detailV2.data.otherTargets.length,2);
    assert.equal(detailV2.data.doctorProgress.uniqueDoctors,1);
    assert.equal(detailV2.data.doctorProgress.assignments,1);
    assert.equal(detailV2.data.totals.completedVisits,0);
    assert.equal((await call('/api/manager/reps/'+otherRep.id+'/v2-targets','GET',
      null,cookies.M)).status,404);
    assert.equal((await call('/api/manager/reps/'+rep.id+'/v2-targets','GET',
      null,loginB.cookie)).status,403);
    const repDetailBalance=await call('/api/manager/reps/'+rep.id+'/detail','GET',
      null,cookies.M);
    assert.equal(repDetailBalance.status,200,JSON.stringify(repDetailBalance.data));
    assert.equal(repDetailBalance.data.leaveBalance.allocatedDays,rep.annualLeaveBalance);
    assert.equal(repDetailBalance.data.leaveBalance.remainingDays,rep.annualLeaveBalance);
    assert.equal(repDetailBalance.data.leaveBalance.carriedDays,0);
    assert.equal(repDetailBalance.data.leaveBalance.adjustmentDays,0);
    assert.equal(repDetailBalance.data.leaveBalance.accountingMode,'LEGACY_NO_LEDGER');
    const managerDoctors=await call('/api/doctors','GET',null,cookies.M);
    assert.deepEqual(managerDoctors.data.map(d=>d.id),[doctor.id]);
    const managerPharmacies=await call('/api/pharmacies','GET',null,cookies.M);
    assert.equal(managerPharmacies.data.length,1);
    const managerHospitals=await call('/api/hospitals','GET',null,cookies.M);
    assert.equal(managerHospitals.data.length,1);
    const managerDetails=await call('/api/areas/'+a1.id+'/details','GET',null,cookies.M);
    assert.equal(managerDetails.status,200);
    assert.equal(managerDetails.data.doctors.some(x=>x.id===archivedDoctor.id),false);
    assert.equal(managerDetails.data.pharmacies.some(x=>x.id===archivedPharmacy.id),false);
    assert.equal(managerDetails.data.hospitals.some(x=>x.id===archivedHospital.id),false);
    const adminDetails=await call('/api/areas/'+a1.id+'/details','GET',null,cookies.A);
    assert.equal(adminDetails.status,200);
    assert.ok(adminDetails.data.doctors.some(x=>x.id===archivedDoctor.id));
    assert.ok(adminDetails.data.pharmacies.some(x=>x.id===archivedPharmacy.id));
    assert.ok(adminDetails.data.hospitals.some(x=>x.id===archivedHospital.id));
    assert.equal((await call('/api/areas/'+a2.id+'/details','GET',null,cookies.M)).status,404);
    assert.equal((await call('/api/areas/'+a3.id+'/details','GET',null,cookies.M)).status,404);
    assert.equal((await call('/api/areas/'+b1.id+'/details','GET',null,cookies.A)).status,404);
    assert.equal((await call('/api/reps/'+otherRep.id+'/doctors','GET',null,cookies.M)).status,403);
    assert.equal((await call('/api/weekly-visits-count?repId='+otherRep.id,
      'GET',null,cookies.M)).status,403);
    assert.equal((await call('/api/doctors?includeArchived=true','GET',null,cookies.M)).status,403);
    assert.deepEqual((await call('/api/visits?repId='+otherRep.id,'GET',null,cookies.M)).data,[]);
    assert.deepEqual((await call('/api/leaves?repId='+otherRep.id,'GET',null,cookies.M)).data,[]);
    assert.equal((await call('/api/visits?repId='+otherRep.id,'GET',null,cookies.R)).status,403);
    assert.equal((await call('/api/leaves?repId='+otherRep.id,'GET',null,cookies.R)).status,403);

    // End-to-end legacy manager controls, after the initial read-isolation checks.
    // Mutations remain inside the currently assigned team and areas only.
    const managerRepCreate=await call('/api/manager/reps','POST',{
      name:'New managed rep '+seed,username:'managed-rep-'+seed,password,
      dailyTarget:7,areaIds:[a1.id],specialtyMode:'TEAM',customSpecialties:[]
    },cookies.M);
    assert.equal(managerRepCreate.status,201,JSON.stringify(managerRepCreate.data));
    const managedRepId=managerRepCreate.data.user.id;
    assert.equal((await prisma.user.findUnique({where:{id:managedRepId}})).teamId,teamA.id);
    const managerRepUpdate=await call('/api/manager/reps/'+managedRepId,'PATCH',{
      dailyTarget:9,annualLeaveBalance:15,areaIds:[a1.id]
    },cookies.M);
    assert.equal(managerRepUpdate.status,200,JSON.stringify(managerRepUpdate.data));
    assert.equal(managerRepUpdate.data.user.dailyTarget,9);
    assert.equal(managerRepUpdate.data.user.annualLeaveBalance,15);
    assert.equal((await call('/api/manager/reps/'+otherRep.id,'PATCH',
      {dailyTarget:12},cookies.M)).status,404);
    assert.equal((await call('/api/manager/reps/'+managedRepId,'PATCH',
      {areaIds:[a2.id]},cookies.M)).status,403);

    const teamEdit=await call('/api/manager/team','PATCH',{
      specialties:['Cardiology','Internal medicine'],
      productIds:[newProduct.data.id]
    },cookies.M);
    assert.equal(teamEdit.status,200,JSON.stringify(teamEdit.data));
    assert.deepEqual(teamEdit.data.specialties.map(x=>x.specialty).sort(),
      ['Cardiology','Internal medicine']);
    const areaCreate=await call('/api/manager/areas','POST',{
      name:'Managed area '+seed,city:'Aleppo',
      newGroupName:'Managed group '+seed,repIds:[rep.id]
    },cookies.M);
    assert.equal(areaCreate.status,201,JSON.stringify(areaCreate.data));
    const managedAreaId=areaCreate.data.id;
    const updatedArea=await call('/api/manager/areas/'+managedAreaId,'PATCH',
      {name:'Updated managed area '+seed},cookies.M);
    assert.equal(updatedArea.status,200,JSON.stringify(updatedArea.data));
    assert.equal((await call('/api/manager/areas/'+a2.id,'PATCH',
      {name:'Denied'},cookies.M)).status,404);
    assert.equal((await call('/api/manager/areas','POST',{
      name:'Forbidden area '+seed,repIds:[otherRep.id]
    },cookies.M)).status,403);
    const areaPerformance=await call('/api/manager/areas/'+managedAreaId+'/performance',
      'GET',null,cookies.M);
    assert.equal(areaPerformance.status,200,JSON.stringify(areaPerformance.data));
    assert.equal(areaPerformance.data.reps.length,1);

    const newManagedDoctor=await call('/api/doctors','POST',{
      areaId:a1.id,name:'Manager doctor '+seed,specialty:'Cardiology',grade:'A'
    },cookies.M);
    assert.equal(newManagedDoctor.status,201,JSON.stringify(newManagedDoctor.data));
    const newManagedPharmacy=await call('/api/pharmacies','POST',{
      areaId:a1.id,name:'Manager pharmacy '+seed,grade:'A',kind:'مستقلة',target:4
    },cookies.M);
    assert.equal(newManagedPharmacy.status,201,JSON.stringify(newManagedPharmacy.data));
    const newManagedHospital=await call('/api/hospitals','POST',{
      areaId:a1.id,name:'Manager hospital '+seed,category:'خاص',
      specialty:'عام',target:4
    },cookies.M);
    assert.equal(newManagedHospital.status,201,JSON.stringify(newManagedHospital.data));
    assert.equal((await call('/api/doctors','POST',{
      areaId:a2.id,name:'Outside area '+seed,specialty:'Cardiology'
    },cookies.M)).status,403);
    assert.equal((await call('/api/pharmacies','POST',{
      areaId:a2.id,name:'Outside pharmacy '+seed
    },cookies.M)).status,403);
    assert.equal((await call('/api/hospitals','POST',{
      areaId:a2.id,name:'Outside hospital '+seed
    },cookies.M)).status,403);
    // Manager may edit only exclusive, non-shared team entities.
    const doctorEdit=await call('/api/manager/medical/doctors/'+newManagedDoctor.data.id,
      'PATCH',{name:'Updated managed doctor '+seed,grade:'B'},cookies.M);
    assert.equal(doctorEdit.status,200,JSON.stringify(doctorEdit.data));
    assert.equal(doctorEdit.data.grade,'B');
    const pharmacyEdit=await call('/api/manager/medical/pharmacies/'+newManagedPharmacy.data.id,
      'PATCH',{name:'Updated managed pharmacy '+seed,target:5},cookies.M);
    assert.equal(pharmacyEdit.status,200,JSON.stringify(pharmacyEdit.data));
    assert.equal(pharmacyEdit.data.target,5);
    const hospitalEdit=await call('/api/manager/medical/hospitals/'+newManagedHospital.data.id,
      'PATCH',{name:'Updated managed hospital '+seed,target:6},cookies.M);
    assert.equal(hospitalEdit.status,200,JSON.stringify(hospitalEdit.data));
    assert.equal(hospitalEdit.data.target,6);
    const attentionDoctors=await call('/api/doctors?areaId='+a1.id+
      '&grade=B&attention=true&search=Updated%20managed%20doctor','GET',null,cookies.M);
    assert.equal(attentionDoctors.status,200,JSON.stringify(attentionDoctors.data));
    assert.ok(attentionDoctors.data.some(row=>row.id===newManagedDoctor.data.id),
      'New B doctor must appear in its grade/follow-up filtered results');
    const attentionPharmacies=await call('/api/pharmacies?areaId='+a1.id+
      '&grade=A&attention=true','GET',null,cookies.M);
    assert.equal(attentionPharmacies.status,200,JSON.stringify(attentionPharmacies.data));
    assert.ok(attentionPharmacies.data.some(row=>row.id===newManagedPharmacy.data.id));
    const attentionHospitals=await call('/api/hospitals?areaId='+a1.id+
      '&category='+encodeURIComponent('خاص')+'&attention=true','GET',null,cookies.M);
    assert.equal(attentionHospitals.status,200,JSON.stringify(attentionHospitals.data));
    assert.ok(attentionHospitals.data.some(row=>row.id===newManagedHospital.data.id));
    assert.equal((await call('/api/doctors?grade=INVALID','GET',null,cookies.M)).status,400);
    assert.equal((await call('/api/doctors?attention=maybe','GET',null,cookies.M)).status,400);
    assert.equal((await call('/api/doctors?attention=true','GET',null,cookies.R)).status,403);
    assert.equal((await call('/api/doctors?attention=true','GET',null,cookies.A)).status,403);
    assert.equal((await call('/api/manager/medical/doctors/'+otherDoctor.id,
      'PATCH',{name:'Forbidden'},cookies.M)).status,403);
    assert.equal((await call('/api/manager/medical/doctors/'+newManagedDoctor.data.id,
      'PATCH',{areaId:a2.id},cookies.M)).status,400);
    // A previously exclusive area becomes shared: manager cannot alter
    // global medical metadata belonging to another team's users.
    await prisma.repArea.create({data:{repId:otherRep.id,areaId:a1.id}});
    assert.equal((await call('/api/manager/medical/doctors/'+newManagedDoctor.data.id,
      'PATCH',{name:'Shared record forbidden'},cookies.M)).status,403);
    await prisma.repArea.delete({where:{repId_areaId:{repId:otherRep.id,areaId:a1.id}}});
    const medicalStats=await call('/api/manager/medical-stats?kind=doctors',
      'GET',null,cookies.M);
    assert.equal(medicalStats.status,200,JSON.stringify(medicalStats.data));
    assert.ok(Array.isArray(medicalStats.data));
    assert.equal((await call('/api/manager/reps/'+managedRepId+
      '/detail?period=week&onDate=2026-11-20','GET',null,cookies.M)).status,200);
    const weekActivity=await call('/api/manager/team-weekly-activity?onDate=2026-11-20',
      'GET',null,cookies.M);
    assert.equal(weekActivity.status,200,JSON.stringify(weekActivity.data));
    assert.equal(weekActivity.data.days.length,7);
    const managerDistribution=await call('/api/manager/visit-distribution?period=week'+
      '&onDate=2026-11-20','GET',null,cookies.M);
    assert.equal(managerDistribution.status,200,JSON.stringify(managerDistribution.data));
    assert.deepEqual(Object.keys(managerDistribution.data.byType).sort(),
      ['DOCTOR','HOSPITAL','PHARMACY'].sort());
    assert.ok(Array.isArray(managerDistribution.data.byRep));
    assert.equal((await call('/api/manager/visit-distribution?period=invalid',
      'GET',null,cookies.M)).status,400);
    const companyDistribution=await call('/api/manager/visit-distribution','GET',null,cookies.A);
    assert.equal(companyDistribution.status,200);
    assert.ok(companyDistribution.data.byRep.some(row=>row.id===otherRep.id));
    assert.ok(companyDistribution.data.byRep.some(row=>row.id===rep.id));
    const selectedDistribution=await call('/api/manager/visit-distribution?teamId='+teamOther.id,
      'GET',null,cookies.A);
    assert.equal(selectedDistribution.status,200);
    assert.ok(selectedDistribution.data.byRep.some(row=>row.id===otherRep.id));
    assert.ok(!selectedDistribution.data.byRep.some(row=>row.id===rep.id));
    const selectedSummary=await call('/api/analytics/summary?teamId='+teamOther.id,'GET',null,cookies.A);
    assert.equal(selectedSummary.status,200);
    assert.ok(selectedSummary.data.frequency.items.some(row=>row.id===otherDoctor.id));
    assert.ok(selectedSummary.data.frequency.items.every(row=>row.teamId===teamOther.id));
    assert.ok(selectedSummary.data.coverage.areas.every(row=>row.teamId===teamOther.id));
    for(const path of ['manager/visit-distribution','analytics/summary','analytics/area-coverage',
      'analytics/frequency','analytics/frequency.xlsx']){
      const endpoint='/api/'+path+'?teamId=';
      assert.equal((await call(endpoint+foreignTeam.id,'GET',null,cookies.A)).status,404,path);
      assert.equal((await call(endpoint+'bad-id','GET',null,cookies.A)).status,400,path);
      assert.equal((await call(endpoint+teamOther.id,'GET',null,cookies.M)).status,403,path);
      assert.equal((await call(endpoint+teamOther.id,'GET',null,cookies.R)).status,403,path);
    }
    const managerFrequencyWeek=await call('/api/analytics/frequency?period=week'+
      '&onDate=2026-11-20','GET',null,cookies.M);
    assert.equal(managerFrequencyWeek.status,200,JSON.stringify(managerFrequencyWeek.data));
    assert.equal(managerFrequencyWeek.data.period,'week');
    assert.equal(managerFrequencyWeek.data.periodStart,'2026-11-14');
    assert.equal((await call('/api/analytics/area-coverage?period=month'+
      '&onDate=2026-11-20','GET',null,cookies.M)).status,200);
    const filteredLeaves=await call('/api/leaves?repId='+rep.id+
      '&search='+encodeURIComponent(rep.name)+'&from=2026-11-01&to=2026-12-01',
      'GET',null,cookies.M);
    assert.equal(filteredLeaves.status,200,JSON.stringify(filteredLeaves.data));
    assert.ok(filteredLeaves.data.some(row=>row.id===attachedLeave.data.id));
    const managerDashboard=await call('/api/dashboard','GET',null,cookies.M);
    assert.equal(managerDashboard.status,200);
    assert.equal(typeof managerDashboard.data.reports,'number');
    assert.equal(typeof managerDashboard.data.pendingLeaves,'number');
    const filteredTours=await call('/api/visits?areaId='+a1.id+
      '&search=Manager%20doctor','GET',null,cookies.M);
    assert.equal(filteredTours.status,200,JSON.stringify(filteredTours.data));
    assert.ok(Array.isArray(filteredTours.data));
    const filteredExcel=await call('/api/reports/visits.xlsx?from=2026-11-01'+
      '&to=2026-11-20&areaId='+a1.id+'&type=DOCTOR&search=Manager',
      'GET',null,cookies.M);
    assert.equal(filteredExcel.status,200,JSON.stringify(filteredExcel.data));
    // Company admins may read one entity, never the unbounded manager list.
    assert.equal((await call('/api/manager/medical-stats?kind=doctors',
      'GET',null,cookies.A)).status,403);
    const companyMedicalStats='/api/manager/medical-stats?kind=doctors&entityId=';
    const companyDetail=await call(companyMedicalStats+doctor.id,'GET',null,cookies.A);
    assert.equal(companyDetail.status,200);
    assert.deepEqual(companyDetail.data.map(row=>row.id),[doctor.id]);
    assert.equal((await call(companyMedicalStats+foreignDoctor.id,'GET',null,cookies.A)).status,404);
    assert.equal((await call(companyMedicalStats+doctor.id,'GET',null,loginB.cookie)).status,404);
    assert.equal((await call(companyMedicalStats+doctor.id,'GET',null,cookies.R)).status,403);

    // Company directory pages are explicit, bounded and tenant-isolated. The
    // selected team's current area membership must not narrow company stats.
    const directory='/api/manager/medical-stats?directory=true&kind=';
    for(const [kind,archived] of [['doctors',archivedDoctor],['pharmacies',archivedPharmacy],
      ['hospitals',archivedHospital]]){
      const active=await call(directory+kind+'&limit=500','GET',null,cookies.A);
      assert.equal(active.status,200,JSON.stringify(active.data));
      const listed=await call('/api/'+kind,'GET',null,cookies.A);
      assert.deepEqual(active.data.map(row=>row.id),listed.data.map(row=>row.id));
      assert.ok(!active.data.some(row=>row.id===archived.id));
      const archivedPage=await call(directory+kind+'&includeArchived=true','GET',null,cookies.A);
      assert.equal(archivedPage.status,200);
      assert.ok(archivedPage.data.some(row=>row.id===archived.id&&row.coverage===0));
      const first=await call(directory+kind+'&limit=1&offset=0','GET',null,cookies.A);
      const second=await call(directory+kind+'&limit=1&offset=1','GET',null,cookies.A);
      assert.deepEqual(first.data,active.data.slice(0,1));
      assert.deepEqual(second.data,active.data.slice(1,2));
    }
    const emptyForeign=await call(directory+'doctors','GET',null,loginB.cookie);
    assert.deepEqual(emptyForeign.data.map(row=>row.id),[foreignDoctor.id]);
    assert.equal((await call(directory+'doctors&limit=501','GET',null,cookies.A)).status,400);
    assert.equal((await call(directory+'doctors&includeArchived=maybe','GET',null,cookies.A)).status,400);
    assert.equal((await call(directory+'doctors','GET',null,cookies.M)).status,403);
    assert.equal((await call(directory+'doctors','GET',null,cookies.R)).status,403);
    const teamAreas=await call('/api/areas?teamId='+teamA.id,'GET',null,cookies.A);
    assert.equal(teamAreas.status,200);
    assert.ok(teamAreas.data.some(area=>area.id===a1.id));
    assert.ok(!teamAreas.data.some(area=>area.id===a2.id||area.id===a3.id||area.id===b1.id));
    assert.deepEqual((await call('/api/areas?teamId='+foreignTeam.id,'GET',null,cookies.A)).data,[]);
    assert.equal((await call('/api/areas?teamId='+teamA.id,'GET',null,cookies.M)).status,403);
    assert.equal((await call('/api/areas?teamId='+teamA.id,'GET',null,cookies.R)).status,403);
    const {cycleBounds}=require('../src/doctor-goal-service');
    const {start:visitDate}=cycleBounds(await prisma.companySettings.findUnique({where:{companyId:ca.id}}));
    for(const visitor of [rep,otherRep])await prisma.visit.create({data:{
      clientVisitId:randomUUID(),companyId:ca.id,repId:visitor.id,
      teamIdAtVisit:visitor.teamId,type:'DOCTOR',visitDate,
      latitude:36,longitude:37,locationAccuracy:10,locationCapturedAt:new Date(),
      targets:{create:{doctorId:newManagedDoctor.data.id,areaIdAtVisit:a1.id}}
    }});
    const companyCombined=await call(directory+'doctors&limit=500','GET',null,cookies.A);
    const combined=companyCombined.data.find(row=>row.id===newManagedDoctor.data.id);
    assert.equal(combined.total,2);
    assert.equal(combined.cycleCount,2);
    assert.equal(combined.coverage,100);
    const oneEntity=await call(companyMedicalStats+newManagedDoctor.data.id,'GET',null,cookies.A);
    assert.deepEqual(oneEntity.data,[combined]);
    const oneTeam=await call('/api/manager/medical-stats?kind=doctors','GET',null,cookies.M);
    assert.equal(oneTeam.data.find(row=>row.id===newManagedDoctor.data.id).cycleCount,1);
    assert.equal((await call('/api/manager/areas/'+managedAreaId+'/performance',
      'GET',null,loginB.cookie)).status,403);

    // Denied cross-tenant writes must not mutate records or emit audit entries.
    const before=await prisma.auditLog.count({where:{companyId:ca.id}});
    assert.equal((await call('/api/doctors/'+foreignDoctor.id+'/status',
      'PATCH',{active:false},cookies.A)).status,404);
    assert.equal((await call('/api/doctor-goals','PUT',{
      scope:'TEAM',ownerId:teamA.id,doctorId:foreignDoctor.id,target:5
    },cookies.A)).status,404);
    assert.equal((await call('/api/users','POST',{
      role:'REP',name:'Invalid foreign assignment',username:'invalid-'+seed,
      password,teamId:foreignTeam.id
    },cookies.A)).status,400);
    assert.equal(await prisma.auditLog.count({where:{companyId:ca.id}}),before,
      'Denied cross-tenant mutations must have no audit records');
    assert.equal((await prisma.doctor.findUnique({where:{id:foreignDoctor.id}})).active,true);
    assert.equal(await prisma.user.count({where:{username:'invalid-'+seed}}),0);
    assert.equal(await prisma.doctorVisitGoal.count({where:{companyId:ca.id}}),0);
    assert.equal((await call('/api/doctors','GET',null,loginB.cookie)).data
      .some(d=>d.id===doctor.id||d.id===otherDoctor.id),false);
  }finally{
    const companies={in:companyIds};
    try{
      await prisma.authSession.deleteMany({where:{userId:{in:globalUserIds}}});
      await prisma.auditLog.deleteMany({where:{actorId:{in:globalUserIds}}});
      await prisma.authSession.deleteMany({where:{user:{companyId:companies}}});
      await prisma.auditLog.deleteMany({where:{companyId:companies}});
      await prisma.doctorVisitGoal.deleteMany({where:{companyId:companies}});
      await prisma.doctorImportBatch.deleteMany({where:{companyId:companies}});
      await prisma.leaveRequest.deleteMany({where:{companyId:companies}});
      await prisma.repReportSubmission.deleteMany({where:{companyId:companies}});
      await prisma.visitTarget.deleteMany({where:{visit:{companyId:companies}}});
      await prisma.visit.deleteMany({where:{companyId:companies}});
      await prisma.repArea.deleteMany({where:{rep:{companyId:companies}}});
      await prisma.user.deleteMany({where:{companyId:companies}});
      await prisma.doctor.deleteMany({where:{companyId:companies}});
      await prisma.pharmacy.deleteMany({where:{companyId:companies}});
      await prisma.hospital.deleteMany({where:{companyId:companies}});
      await prisma.product.deleteMany({where:{companyId:companies}});
      await prisma.areaGroup.deleteMany({where:{companyId:companies}});
      await prisma.area.deleteMany({where:{companyId:companies}});
      await prisma.team.deleteMany({where:{companyId:companies}});
      await prisma.company.deleteMany({where:{id:companies}});
      await prisma.user.deleteMany({where:{id:{in:globalUserIds}}});
    }finally{
      await new Promise(resolve=>server.close(resolve));
      await prisma.$disconnect();
    }
  }
});
