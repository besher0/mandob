'use strict';
const express=require('express');
const {prisma,login,logout,authenticate,publicUser,MAX_GPS_ACCURACY_METERS}=require('./auth');
const {registerRoutes}=require('./routes');
const {createAuthenticatedRateLimit,createSourceRateLimit}=require('./api-rate-limit');
const {createRequestMonitor}=require('./request-monitor');
const {createHealthHandlers}=require('./health');
const requestMonitor=createRequestMonitor();
const app=express();
app.use(requestMonitor.middleware);
app.disable('x-powered-by');
app.set('trust proxy',process.env.TRUST_PROXY==='1' ? 1 : false);
// Even rejected API requests (including preflight and malformed bodies) must not be cached.
app.use('/api',(_req,res,next)=>{
  res.setHeader('Cache-Control','no-store');
  next();
});
app.use((req,res,next)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy',"frame-ancestors 'none'");
  const origin=req.get('origin'), expected=process.env.WEB_ORIGIN;
  // Append rather than replace any existing Vary values.
  res.vary('Origin');
  if(origin && expected && origin===expected) {
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Access-Control-Allow-Credentials','true');
    res.setHeader('Access-Control-Allow-Headers','Content-Type');
    res.setHeader('Access-Control-Allow-Methods','GET,POST,PATCH,PUT,DELETE,OPTIONS');
  }
  if(req.method==='OPTIONS')return res.sendStatus(origin && origin!==expected ? 403:204);
  if(origin && (!expected || origin!==expected))return res.status(403).json({error:'Origin not allowed'});
  next();
});
// Reject excessive source traffic before parsing payloads or looking up sessions.
app.use('/api',createSourceRateLimit());
// Only leave submissions allow a small base64 attachment; all other routes stay at 128 KB.
app.use('/api/leaves',express.json({limit:'3mb'}));
app.use(express.json({limit:'128kb'}));
const wrap=handler=>(req,res,next)=>Promise.resolve().then(()=>handler(req,res)).catch(next);
const health=createHealthHandlers({checkDatabase:()=>prisma.$queryRaw`SELECT 1`});
app.get('/livez',health.live);
app.get('/healthz',wrap(health.ready));
app.post('/api/login',wrap(login));
app.use('/api',authenticate);
app.use('/api',createAuthenticatedRateLimit());
// Sales managers are never authorized on legacy medical/team/administrative API
// routes. Their access is limited to the isolated sales namespace and session.
app.use('/api',(req,res,next)=>{
  if(req.user?.role==='PRODUCT_MANAGER'&&!['/me','/logout'].includes(req.path)&&!req.path.startsWith('/product-manager/')) return res.status(403).json({error:'ليس لديك صلاحية'});
  if(req.user?.role==='SALES_MANAGER'&&
    !['/me','/logout'].includes(req.path)&&!req.path.startsWith('/sales/'))
    return res.status(403).json({error:'حساب مدير المبيعات مخصص للمبيعات فقط'});
  next();
});
app.get('/api/me',(req,res)=>res.json({user:publicUser(req.user)}));
// Expose the effective server-side GPS policy to logged-in clients; never duplicate it in the web build.
app.get('/api/visit-location-policy',(_req,res)=>res.json({maxAccuracyMeters:MAX_GPS_ACCURACY_METERS}));
app.post('/api/logout',wrap(logout));
registerRoutes(app,wrap);
// All unknown authenticated API paths return a stable JSON error, not an HTML page.
app.use('/api',(_req,res)=>res.status(404).json({error:'المسار غير موجود'}));
app.use((err,_req,res,next)=>{
  if(res.headersSent)return next(err);
  if(err.code==='SPREADSHEET_BUSY'){
    res.setHeader('Retry-After','5');
    return res.status(503).json({error:'الخادم مشغول بمعالجة ملفات Excel، أعد المحاولة بعد قليل',code:'SPREADSHEET_BUSY'});
  }
  if(err.code==='GPS_INVALID')return res.status(400).json({error:err.message,code:'GPS_INVALID'});
  if(err.code==='P2028')return res.status(503).json({error:'انتهت مهلة حفظ الجولة قبل اكتمال العملية. أعد المحاولة بنفس الطلب.',code:'TRANSACTION_TIMEOUT'});
  if(err.code==='P2024')return res.status(503).json({error:'الخادم مشغول باتصالات قاعدة البيانات. أعد المحاولة بعد لحظات.',code:'DB_POOL_TIMEOUT'});
  if(err.code==='P1001')return res.status(503).json({error:'تعذر الوصول إلى قاعدة البيانات مؤقتاً. أعد المحاولة.',code:'DB_UNAVAILABLE'});
  // Express body parsing errors are client mistakes, not server exceptions.
  if(err instanceof SyntaxError && err.status===400 && 'body' in err)
    return res.status(400).json({error:'JSON غير صالح'});
  if(err.type==='entity.too.large')return res.status(413).json({error:'حجم الطلب كبير جداً'});
  if(err.code==='P2034')return res.status(409).json({error:'تعارض أثناء حفظ البيانات، أعد المحاولة'});
  if(err.code==='P2002')return res.status(409).json({error:'هذا السجل موجود مسبقاً'});
  if(err.code==='P2025')return res.status(404).json({error:'السجل غير موجود'});
  if(['P2003','P2014'].includes(err.code))
    return res.status(409).json({error:'السجل مرتبط ببيانات أخرى أو المرجع غير صالح'});
  if(['P2000','P2011','P2023'].includes(err.code))
    return res.status(400).json({error:'البيانات المرسلة غير صالحة'});
  const status=Number.isInteger(err.status) && err.status>=400 && err.status<=599?err.status:500;
  if(status>=500){
    // Do not log raw exceptions: Prisma metadata and messages may contain private data.
    const code=typeof err.code==='string'&&/^P[0-9]{4}$/.test(err.code)?err.code:'UNEXPECTED';
    console.error('Unhandled API error:',{status,code});
  }
  res.status(status).json({error:status<500?err.message:'حدث خطأ داخلي'});
});
module.exports={app,requestMonitor};
