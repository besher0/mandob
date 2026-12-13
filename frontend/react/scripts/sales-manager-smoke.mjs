import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';

const origin='http://127.0.0.1:5174';
const vite=spawn('npm',['run','dev','--','--host','127.0.0.1','--port','5174','--strictPort'],{stdio:'ignore'});
let browser;
try{
  for(let i=0;i<80;i++){
    try{if((await fetch(origin)).ok)break;}catch{}
    if(i===79)throw Error('Vite did not start');
    await new Promise(r=>setTimeout(r,250));
  }
  browser=await chromium.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1536,height:876}});
  const provinceId='province-1',targetId='hospital-1',productId='product-1',agentId='agent-1';
  const user={id:'sales-user',name:'mohamed',role:'SALES_MANAGER',companyId:'company-1'};
  const options={provinces:[{id:provinceId,name:'حلب'}],targets:[{id:targetId,name:'مشفى الاختبار',type:'HOSPITAL',provinceId}],products:[{id:productId,name:'Test product'}],agents:[{id:agentId,name:'وكيل الاختبار',provinceId}]};
  const visits=[],orders=[],posts=[];
  const mockApi=async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    if(path==='/api/me')return json({user});
    if(path==='/api/sales/options')return json(options);
    if(path==='/api/sales/visits'||path==='/api/sales/orders'){
      const rows=path.endsWith('visits')?visits:orders;
      if(req.method()==='POST'){
        const payload=req.postDataJSON();posts.push({path,payload});
        rows.push({id:'row-'+posts.length,province:{name:'حلب'},hospital:{name:'مشفى الاختبار'},visitDate:payload.date,orderDate:payload.date,notes:payload.notes,status:'PENDING',agent:{name:'وكيل الاختبار'},total:'30',items:[]});
        return json(rows.at(-1),201);
      }
      return json({items:rows,total:rows.length,page:1});
    }
    return json({error:'غير مسموح'},403);
  };
  await page.route('**/api/**',mockApi);
  await page.goto(origin);
  await page.waitForURL('**/sales-manager/visits');
  await page.getByText('لا توجد زيارات مسجلة',{exact:true}).waitFor();
  await page.getByRole('button',{name:'+ إضافة زيارة',exact:true}).click();
  await page.getByRole('combobox',{name:'المحافظة',exact:true}).selectOption(provinceId);
  await page.getByLabel('الصيدلية أو المشفى',{exact:true}).selectOption('HOSPITAL:'+targetId);
  await page.getByLabel('ملاحظة',{exact:true}).fill('زيارة تجريبية');
  await page.getByRole('button',{name:'تسجيل الزيارة',exact:true}).click();
  await page.getByText('تم تسجيل الزيارة بنجاح',{exact:true}).waitFor();
  assert.equal(posts[0].payload.targetType,'HOSPITAL');
  assert.equal(posts[0].payload.targetId,targetId);
  await page.getByRole('button',{name:'المبيعات',exact:true}).click();
  await page.waitForURL('**/sales-manager/sales');
  await page.getByText('لا توجد طلبات بيع',{exact:true}).waitFor();
  await page.getByRole('button',{name:'+ إضافة طلب بيع',exact:true}).click();
  await page.getByLabel('المحافظة',{exact:true}).selectOption(provinceId);
  await page.getByLabel('الصيدلية أو المشفى',{exact:true}).selectOption('HOSPITAL:'+targetId);
  await page.getByLabel('الوكيل المنفّذ',{exact:true}).selectOption(agentId);
  await page.getByLabel('الصنف',{exact:true}).selectOption(productId);
  await page.getByLabel('الكمية المباعة',{exact:true}).fill('3');
  await page.getByLabel('سعر الوحدة — ل.س',{exact:true}).fill('10');
  await page.getByRole('button',{name:'إرسال للمدير العام',exact:true}).click();
  await page.getByText('تم إرسال الطلب للمدير العام',{exact:true}).waitFor();
  assert.equal(posts[1].payload.agentId,agentId);
  assert.equal(posts[1].payload.items[0].quantity,3);
  assert.equal(posts[1].payload.currency,'SYP');
  await page.getByText('بانتظار المراجعة',{exact:true}).waitFor();
  await page.goto(origin+'/company/dashboard');
  await page.waitForURL('**/sales-manager/visits');
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.locator('.sales-manager-shell').isVisible());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'Mobile horizontal overflow');
  // New browser context: simulate a lazy module missing after a deploy.
  // The navigation shell must remain usable; recovery requires a user action.
  const failedPage=await browser.newPage({viewport:{width:390,height:844}});
  const before=posts.length;
  const modulePattern='**/src/SalesManagerPage.tsx*';
  let blocked=0;
  try{
    await failedPage.route('**/api/**',mockApi);
    await failedPage.route(modulePattern,route=>{blocked++;return route.abort('failed');});
    await failedPage.goto(origin);
    await failedPage.getByRole('alert').filter({hasText:'تعذر تحميل الصفحة'}).waitFor();
    assert.ok(blocked>0,'Expected to intercept the lazy route import');
    assert.ok(await failedPage.getByRole('button',{name:'تسجيل الخروج'}).isVisible());
    assert.equal(posts.length,before,'Page failure must not replay writes');
    await failedPage.unroute(modulePattern);
    await failedPage.getByRole('button',{name:'إعادة تحميل الصفحة'}).click();
    await failedPage.getByRole('button',{name:'+ إضافة زيارة',exact:true}).waitFor();
    assert.equal(posts.length,before,'Manual recovery must not replay writes');
    console.log('Lazy module failure and explicit reload recovery passed');
  }finally{await failedPage.close();}
  console.log('Sales manager routing, visit, order and mobile smoke passed');
}finally{
  if(browser)await browser.close();
  vite.kill('SIGTERM');
}
