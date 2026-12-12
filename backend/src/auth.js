'use strict';
require('dotenv').config();
const crypto = require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const SCRYPT_OPTIONS={N:16384,r:8,p:1,maxmem:64*1024*1024};
const { PrismaClient } = require('@prisma/client');
const {createLoginAttemptLimiter}=require('./login-attempts');
const prisma = new PrismaClient();
const COOKIE = 'mandob_session';
const TTL_MS = 8 * 60 * 60 * 1000;
const DEFAULT_MAX_GPS_ACCURACY_METERS = 500;
function parseMaxGpsAccuracy(raw=process.env.MAX_GPS_ACCURACY_METERS){
  if(raw===undefined)return DEFAULT_MAX_GPS_ACCURACY_METERS;
  const value=Number(String(raw).trim());
  if(!String(raw).trim()||!Number.isFinite(value)||value<=0)
    throw new Error('MAX_GPS_ACCURACY_METERS must be a positive finite number');
  return value;
}
const MAX_GPS_ACCURACY_METERS=parseMaxGpsAccuracy();
const identityAttempts=createLoginAttemptLimiter();
// Throttle username rotation from one source as well as repeated guesses for one account.
const sourceAttempts=createLoginAttemptLimiter({maxFailures:50});
// Bound asynchronous authentication work instead of filling the worker queue.
const activeLoginChecks=new Set();
const MAX_CONCURRENT_LOGIN_CHECKS=4;

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256)
    throw new HttpError(400, 'كلمة المرور يجب أن تكون 12 محرفاً على الأقل');
}
function encodePasswordHash(salt,digest) {
  return ['scrypt','16384','8','1',salt.toString('hex'),digest.toString('hex')].join('$');
}
function hashPassword(password) {
  validatePassword(password);
  const salt=crypto.randomBytes(16);
  return encodePasswordHash(salt,crypto.scryptSync(password,salt,64,SCRYPT_OPTIONS));
}
// Prevent account provisioning from blocking the event loop or queuing unlimited work.
const MAX_CONCURRENT_PASSWORD_HASHES=2;
let activePasswordHashes=0;
async function hashPasswordAsync(password) {
  validatePassword(password);
  if(activePasswordHashes>=MAX_CONCURRENT_PASSWORD_HASHES)
    throw new HttpError(503,'الخادم مشغول، أعد المحاولة بعد لحظات');
  activePasswordHashes++;
  try {
    const salt=crypto.randomBytes(16);
    return encodePasswordHash(salt,await scrypt(password,salt,64,SCRYPT_OPTIONS));
  } finally { activePasswordHashes--; }
}

function passwordHashParts(password,encoded) {
  if(typeof password!=='string'||typeof encoded!=='string')return null;
  const p=encoded.split('$');
  if(p.length!==6||p[0]!=='scrypt'||p[1]!=='16384'||p[2]!=='8'||p[3]!=='1'||
      !/^[0-9a-f]{32}$/.test(p[4])||!/^[0-9a-f]{128}$/.test(p[5]))return null;
  return {salt:Buffer.from(p[4],'hex'),expected:Buffer.from(p[5],'hex')};
}
// Keep the synchronous helper for existing offline consumers and tests.
function verifyPassword(password,encoded) {
  const parts=passwordHashParts(password,encoded);
  if(!parts)return false;
  const actual=crypto.scryptSync(password,parts.salt,64,SCRYPT_OPTIONS);
  return crypto.timingSafeEqual(parts.expected,actual);
}
async function verifyPasswordAsync(password,encoded) {
  const parts=passwordHashParts(password,encoded);
  if(!parts)return false;
  const actual=await scrypt(password,parts.salt,64,SCRYPT_OPTIONS);
  return crypto.timingSafeEqual(parts.expected,actual);
}

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function requireRole(user, roles) {
  if (!user || !roles.includes(user.role)) throw new HttpError(403,'ليس لديك صلاحية لتنفيذ العملية');
}

function companyId(user) {
  if (!user?.companyId) throw new HttpError(403,'لا يوجد حساب شركة مرتبط بالمستخدم');
  return user.companyId;
}

function visitScope(user) {
  const c=companyId(user);
  if(user.role==='REP')return {companyId:c,repId:user.id};
  if(user.role==='TEAM_MANAGER')return {companyId:c,teamIdAtVisit:user.teamId||'__NO_TEAM__'};
  if(user.role==='COMPANY_ADMIN')return {companyId:c};
  throw new HttpError(403,'ليس لديك صلاحية');
}
function scope(user) {
  const companyIdValue = companyId(user);
  if (user.role === 'REP') return { companyId: companyIdValue, repId: user.id };
  if (user.role === 'TEAM_MANAGER') return { companyId: companyIdValue, rep: { teamId: user.teamId || '__UNASSIGNED__' } };
  return { companyId: companyIdValue };
}

function asDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400,'تاريخ غير صحيح');
  const d = new Date(value + 'T00:00:00.000Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0,10) !== value) throw new HttpError(400,'تاريخ غير صحيح');
  return d;
}
function requireString(value,label,max=200) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new HttpError(400,'قيمة غير صحيحة: '+label);
  return value.trim();
}
function numericInput(value) {
  // Reject values silently coerced to zero (null, false, '', []).
  // Preserve existing acceptance of finite numbers and numeric strings.
  if(typeof value==='number')return Number.isFinite(value);
  return typeof value==='string' && value.trim().length>0 && Number.isFinite(Number(value));
}
function safeInt(value,label,min=0,max=100000) {
  if(!numericInput(value))throw new HttpError(400,'عدد غير صحيح: '+label);
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400,'عدد غير صحيح: '+label);
  return n;
}
function validateLocation(loc, now=new Date()) {
  const invalidLocation=message=>new HttpError(400,message,'GPS_INVALID');
  if (!loc || typeof loc !== 'object' || Array.isArray(loc)) throw invalidLocation('الموقع مطلوب لإنهاء الجولة');
  const allowed=new Set(['latitude','longitude','accuracy','capturedAt']);
  if(Object.keys(loc).some(key=>!allowed.has(key)))
    throw invalidLocation('حقل موقع غير مسموح');
  if(![loc.latitude,loc.longitude,loc.accuracy].every(numericInput))
    throw invalidLocation('إحداثيات الموقع أو دقته غير مقبولة');
  const latitude = Number(loc.latitude), longitude = Number(loc.longitude), accuracy = Number(loc.accuracy);
  if (![latitude,longitude,accuracy].every(Number.isFinite) || Math.abs(latitude)>90 || Math.abs(longitude)>180 || accuracy<=0 || accuracy>MAX_GPS_ACCURACY_METERS)
    throw invalidLocation('إحداثيات الموقع أو دقته غير مقبولة');
  const capturedAt = new Date(loc.capturedAt);
  const diff = now.getTime()-capturedAt.getTime();
  if (!Number.isFinite(diff) || diff < -60000 || diff > 10*60*1000) throw invalidLocation('يجب التقاط موقع حديث');
  return {latitude,longitude,accuracy,capturedAt};
}
function setCookie(res,token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie',COOKIE+'='+token+'; HttpOnly; SameSite=Strict; Path=/api; Max-Age='+TTL_MS/1000+secure);
}
function clearCookie(res) {
  res.setHeader('Set-Cookie',COOKIE+'=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0'+(process.env.NODE_ENV==='production'?'; Secure':''));
}
function readToken(req) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)'+COOKIE+'=([a-f0-9]{64})(?:;|$)'));
  return m ? m[1] : null;
}
function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function publicUser(user) {
  const {id,name,username,role,companyId,teamId,dailyTarget,annualLeaveBalance}=user;
  return {id,name,username,role,companyId,teamId,dailyTarget,annualLeaveBalance,
    ...(role==='TEAM_MANAGER'&&Array.isArray(user.managedTeamIds)?{managedTeamIds:user.managedTeamIds}:{})};
}
async function authenticate(req,res,next) {
  try {
    const token = readToken(req);
    const session = token ? await prisma.authSession.findUnique({where:{tokenHash:hashToken(token)},
      select:{tokenHash:true,expiresAt:true,activeManagerTeamId:true,
        user:{omit:{passwordHash:true},include:{managedTeams:{select:{teamId:true}}}}}}) : null;
    if (!session || session.expiresAt <= new Date() || !session.user.active) throw new HttpError(401,'يجب تسجيل الدخول');
    if(session.user.role==='TEAM_MANAGER'){
      const ids=session.user.managedTeams.map(link=>link.teamId);
      // Directly created old accounts are kept compatible; the migration
      // backfills a real join record for every existing manager.
      const authorized=ids.length?ids:(session.user.teamId?[session.user.teamId]:[]);
      const selected=authorized.includes(session.activeManagerTeamId)?
        session.activeManagerTeamId:
        authorized.includes(session.user.teamId)?session.user.teamId:authorized[0]||null;
      // The selected team is server-verified on every request. Never trust
      // a browser-selected teamId without verifying its active assignment.
      req.user={...session.user,teamId:selected,managedTeamIds:authorized};
    }else req.user=session.user;
    req.sessionHash = session.tokenHash;
    next();
  } catch (err) { next(err); }
}
async function login(req,res) {
  const username=requireString(req.body?.username,'username',150);
  const password=req.body?.password;
  if(typeof password!=='string'||password.length>256)throw new HttpError(400,'بيانات تسجيل الدخول غير صحيحة');
  const source=String(req.ip),key=source+':'+username.toLowerCase(),now=Date.now();
  if(!identityAttempts.allowed(key,now)||!sourceAttempts.allowed(source,now)||
      activeLoginChecks.size>=MAX_CONCURRENT_LOGIN_CHECKS||activeLoginChecks.has(key))
    throw new HttpError(429,'محاولات كثيرة؛ حاول لاحقاً');
  activeLoginChecks.add(key);
  try{
    const user=await prisma.user.findUnique({where:{username}});
    // Unknown or inactive accounts still do equivalent password work.
    const dummyHash='scrypt$16384$8$1$'+'0'.repeat(32)+'$'+'0'.repeat(128);
    const matches=await verifyPasswordAsync(password,user?.active?user.passwordHash:dummyHash);
    const checkedAt=Date.now();
    // Other concurrent identities from the same source may have hit its limit.
    if(!identityAttempts.allowed(key,checkedAt)||!sourceAttempts.allowed(source,checkedAt))
      throw new HttpError(429,'محاولات كثيرة؛ حاول لاحقاً');
    if(!user?.active||!matches){
      identityAttempts.failed(key,checkedAt);
      sourceAttempts.failed(source,checkedAt);
      throw new HttpError(401,'اسم المستخدم أو كلمة المرور غير صحيحة');
    }
    identityAttempts.succeeded(key);
    const token=crypto.randomBytes(32).toString('hex');
    // Session creation and security audit must succeed or fail together.
    await prisma.$transaction(async(tx)=>{
      await tx.authSession.create({data:{tokenHash:hashToken(token),userId:user.id,expiresAt:new Date(now+TTL_MS)}});
      await tx.auditLog.create({data:{companyId:user.companyId||null,actorId:user.id,
        action:'LOGIN',entity:'SESSION'}});
    });
    setCookie(res,token);
    res.json({user:publicUser(user)});
  }finally{activeLoginChecks.delete(key);}
}
async function logout(req,res) {
  await prisma.$transaction(async(tx)=>{
    const revoked=await tx.authSession.deleteMany({where:{tokenHash:req.sessionHash}});
    if(revoked.count){
      await tx.auditLog.create({data:{companyId:req.user.companyId||null,actorId:req.user.id,
        action:'LOGOUT',entity:'SESSION'}});
    }
  });
  clearCookie(res);
  res.json({success:true});
}

module.exports={prisma,login,logout,authenticate,hashPassword,hashPasswordAsync,verifyPassword,verifyPasswordAsync,
  HttpError,requireRole,companyId,scope,visitScope,asDate,requireString,safeInt,validateLocation,publicUser,
  parseMaxGpsAccuracy,MAX_GPS_ACCURACY_METERS};
 + salt.toString('hex') + '

function passwordHashParts(password,encoded) {
  if(typeof password!=='string'||typeof encoded!=='string')return null;
  const p=encoded.split('$');
  if(p.length!==6||p[0]!=='scrypt'||p[1]!=='16384'||p[2]!=='8'||p[3]!=='1'||
      !/^[0-9a-f]{32}$/.test(p[4])||!/^[0-9a-f]{128}$/.test(p[5]))return null;
  return {salt:Buffer.from(p[4],'hex'),expected:Buffer.from(p[5],'hex')};
}
// Keep the synchronous helper for existing offline consumers and tests.
function verifyPassword(password,encoded) {
  const parts=passwordHashParts(password,encoded);
  if(!parts)return false;
  const actual=crypto.scryptSync(password,parts.salt,64,SCRYPT_OPTIONS);
  return crypto.timingSafeEqual(parts.expected,actual);
}
async function verifyPasswordAsync(password,encoded) {
  const parts=passwordHashParts(password,encoded);
  if(!parts)return false;
  const actual=await scrypt(password,parts.salt,64,SCRYPT_OPTIONS);
  return crypto.timingSafeEqual(parts.expected,actual);
}

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function requireRole(user, roles) {
  if (!user || !roles.includes(user.role)) throw new HttpError(403,'ليس لديك صلاحية لتنفيذ العملية');
}

function companyId(user) {
  if (!user?.companyId) throw new HttpError(403,'لا يوجد حساب شركة مرتبط بالمستخدم');
  return user.companyId;
}

function visitScope(user) {
  const c=companyId(user);
  if(user.role==='REP')return {companyId:c,repId:user.id};
  if(user.role==='TEAM_MANAGER')return {companyId:c,teamIdAtVisit:user.teamId||'__NO_TEAM__'};
  if(user.role==='COMPANY_ADMIN')return {companyId:c};
  throw new HttpError(403,'ليس لديك صلاحية');
}
function scope(user) {
  const companyIdValue = companyId(user);
  if (user.role === 'REP') return { companyId: companyIdValue, repId: user.id };
  if (user.role === 'TEAM_MANAGER') return { companyId: companyIdValue, rep: { teamId: user.teamId || '__UNASSIGNED__' } };
  return { companyId: companyIdValue };
}

function asDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400,'تاريخ غير صحيح');
  const d = new Date(value + 'T00:00:00.000Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0,10) !== value) throw new HttpError(400,'تاريخ غير صحيح');
  return d;
}
function requireString(value,label,max=200) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new HttpError(400,'قيمة غير صحيحة: '+label);
  return value.trim();
}
function numericInput(value) {
  // Reject values silently coerced to zero (null, false, '', []).
  // Preserve existing acceptance of finite numbers and numeric strings.
  if(typeof value==='number')return Number.isFinite(value);
  return typeof value==='string' && value.trim().length>0 && Number.isFinite(Number(value));
}
function safeInt(value,label,min=0,max=100000) {
  if(!numericInput(value))throw new HttpError(400,'عدد غير صحيح: '+label);
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400,'عدد غير صحيح: '+label);
  return n;
}
function validateLocation(loc, now=new Date()) {
  const invalidLocation=message=>new HttpError(400,message,'GPS_INVALID');
  if (!loc || typeof loc !== 'object' || Array.isArray(loc)) throw invalidLocation('الموقع مطلوب لإنهاء الجولة');
  const allowed=new Set(['latitude','longitude','accuracy','capturedAt']);
  if(Object.keys(loc).some(key=>!allowed.has(key)))
    throw invalidLocation('حقل موقع غير مسموح');
  if(![loc.latitude,loc.longitude,loc.accuracy].every(numericInput))
    throw invalidLocation('إحداثيات الموقع أو دقته غير مقبولة');
  const latitude = Number(loc.latitude), longitude = Number(loc.longitude), accuracy = Number(loc.accuracy);
  if (![latitude,longitude,accuracy].every(Number.isFinite) || Math.abs(latitude)>90 || Math.abs(longitude)>180 || accuracy<=0 || accuracy>MAX_GPS_ACCURACY_METERS)
    throw invalidLocation('إحداثيات الموقع أو دقته غير مقبولة');
  const capturedAt = new Date(loc.capturedAt);
  const diff = now.getTime()-capturedAt.getTime();
  if (!Number.isFinite(diff) || diff < -60000 || diff > 10*60*1000) throw invalidLocation('يجب التقاط موقع حديث');
  return {latitude,longitude,accuracy,capturedAt};
}
function setCookie(res,token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie',COOKIE+'='+token+'; HttpOnly; SameSite=Strict; Path=/api; Max-Age='+TTL_MS/1000+secure);
}
function clearCookie(res) {
  res.setHeader('Set-Cookie',COOKIE+'=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0'+(process.env.NODE_ENV==='production'?'; Secure':''));
}
function readToken(req) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)'+COOKIE+'=([a-f0-9]{64})(?:;|$)'));
  return m ? m[1] : null;
}
function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function publicUser(user) {
  const {id,name,username,role,companyId,teamId,dailyTarget,annualLeaveBalance}=user;
  return {id,name,username,role,companyId,teamId,dailyTarget,annualLeaveBalance,
    ...(role==='TEAM_MANAGER'&&Array.isArray(user.managedTeamIds)?{managedTeamIds:user.managedTeamIds}:{})};
}
async function authenticate(req,res,next) {
  try {
    const token = readToken(req);
    const session = token ? await prisma.authSession.findUnique({where:{tokenHash:hashToken(token)},
      select:{tokenHash:true,expiresAt:true,activeManagerTeamId:true,
        user:{omit:{passwordHash:true},include:{managedTeams:{select:{teamId:true}}}}}}) : null;
    if (!session || session.expiresAt <= new Date() || !session.user.active) throw new HttpError(401,'يجب تسجيل الدخول');
    if(session.user.role==='TEAM_MANAGER'){
      const ids=session.user.managedTeams.map(link=>link.teamId);
      // Directly created old accounts are kept compatible; the migration
      // backfills a real join record for every existing manager.
      const authorized=ids.length?ids:(session.user.teamId?[session.user.teamId]:[]);
      const selected=authorized.includes(session.activeManagerTeamId)?
        session.activeManagerTeamId:
        authorized.includes(session.user.teamId)?session.user.teamId:authorized[0]||null;
      // The selected team is server-verified on every request. Never trust
      // a browser-selected teamId without verifying its active assignment.
      req.user={...session.user,teamId:selected,managedTeamIds:authorized};
    }else req.user=session.user;
    req.sessionHash = session.tokenHash;
    next();
  } catch (err) { next(err); }
}
async function login(req,res) {
  const username=requireString(req.body?.username,'username',150);
  const password=req.body?.password;
  if(typeof password!=='string'||password.length>256)throw new HttpError(400,'بيانات تسجيل الدخول غير صحيحة');
  const source=String(req.ip),key=source+':'+username.toLowerCase(),now=Date.now();
  if(!identityAttempts.allowed(key,now)||!sourceAttempts.allowed(source,now)||
      activeLoginChecks.size>=MAX_CONCURRENT_LOGIN_CHECKS||activeLoginChecks.has(key))
    throw new HttpError(429,'محاولات كثيرة؛ حاول لاحقاً');
  activeLoginChecks.add(key);
  try{
    const user=await prisma.user.findUnique({where:{username}});
    // Unknown or inactive accounts still do equivalent password work.
    const dummyHash='scrypt$16384$8$1$'+'0'.repeat(32)+'$'+'0'.repeat(128);
    const matches=await verifyPasswordAsync(password,user?.active?user.passwordHash:dummyHash);
    const checkedAt=Date.now();
    // Other concurrent identities from the same source may have hit its limit.
    if(!identityAttempts.allowed(key,checkedAt)||!sourceAttempts.allowed(source,checkedAt))
      throw new HttpError(429,'محاولات كثيرة؛ حاول لاحقاً');
    if(!user?.active||!matches){
      identityAttempts.failed(key,checkedAt);
      sourceAttempts.failed(source,checkedAt);
      throw new HttpError(401,'اسم المستخدم أو كلمة المرور غير صحيحة');
    }
    identityAttempts.succeeded(key);
    const token=crypto.randomBytes(32).toString('hex');
    // Session creation and security audit must succeed or fail together.
    await prisma.$transaction(async(tx)=>{
      await tx.authSession.create({data:{tokenHash:hashToken(token),userId:user.id,expiresAt:new Date(now+TTL_MS)}});
      await tx.auditLog.create({data:{companyId:user.companyId||null,actorId:user.id,
        action:'LOGIN',entity:'SESSION'}});
    });
    setCookie(res,token);
    res.json({user:publicUser(user)});
  }finally{activeLoginChecks.delete(key);}
}
async function logout(req,res) {
  await prisma.$transaction(async(tx)=>{
    const revoked=await tx.authSession.deleteMany({where:{tokenHash:req.sessionHash}});
    if(revoked.count){
      await tx.auditLog.create({data:{companyId:req.user.companyId||null,actorId:req.user.id,
        action:'LOGOUT',entity:'SESSION'}});
    }
  });
  clearCookie(res);
  res.json({success:true});
}

module.exports={prisma,login,logout,authenticate,hashPassword,verifyPassword,verifyPasswordAsync,
  HttpError,requireRole,companyId,scope,visitScope,asDate,requireString,safeInt,validateLocation,publicUser,
  parseMaxGpsAccuracy,MAX_GPS_ACCURACY_METERS};
 + digest.toString('hex');
}
function hashPassword(password) {
  validatePassword(password);
  const salt=crypto.randomBytes(16);
  return encodePasswordHash(salt,crypto.scryptSync(password,salt,64,SCRYPT_OPTIONS));
}
// Prevent account provisioning from blocking the event loop or queuing unlimited work.
const MAX_CONCURRENT_PASSWORD_HASHES=2;
let activePasswordHashes=0;
async function hashPasswordAsync(password) {
  validatePassword(password);
  if(activePasswordHashes>=MAX_CONCURRENT_PASSWORD_HASHES)
    throw new HttpError(503,'الخادم مشغول، أعد المحاولة بعد لحظات');
  activePasswordHashes++;
  try {
    const salt=crypto.randomBytes(16);
    return encodePasswordHash(salt,await scrypt(password,salt,64,SCRYPT_OPTIONS));
  } finally { activePasswordHashes--; }
}

function passwordHashParts(password,encoded) {
  if(typeof password!=='string'||typeof encoded!=='string')return null;
  const p=encoded.split('$');
  if(p.length!==6||p[0]!=='scrypt'||p[1]!=='16384'||p[2]!=='8'||p[3]!=='1'||
      !/^[0-9a-f]{32}$/.test(p[4])||!/^[0-9a-f]{128}$/.test(p[5]))return null;
  return {salt:Buffer.from(p[4],'hex'),expected:Buffer.from(p[5],'hex')};
}
// Keep the synchronous helper for existing offline consumers and tests.
function verifyPassword(password,encoded) {
  const parts=passwordHashParts(password,encoded);
  if(!parts)return false;
  const actual=crypto.scryptSync(password,parts.salt,64,SCRYPT_OPTIONS);
  return crypto.timingSafeEqual(parts.expected,actual);
}
async function verifyPasswordAsync(password,encoded) {
  const parts=passwordHashParts(password,encoded);
  if(!parts)return false;
  const actual=await scrypt(password,parts.salt,64,SCRYPT_OPTIONS);
  return crypto.timingSafeEqual(parts.expected,actual);
}

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function requireRole(user, roles) {
  if (!user || !roles.includes(user.role)) throw new HttpError(403,'ليس لديك صلاحية لتنفيذ العملية');
}

function companyId(user) {
  if (!user?.companyId) throw new HttpError(403,'لا يوجد حساب شركة مرتبط بالمستخدم');
  return user.companyId;
}

function visitScope(user) {
  const c=companyId(user);
  if(user.role==='REP')return {companyId:c,repId:user.id};
  if(user.role==='TEAM_MANAGER')return {companyId:c,teamIdAtVisit:user.teamId||'__NO_TEAM__'};
  if(user.role==='COMPANY_ADMIN')return {companyId:c};
  throw new HttpError(403,'ليس لديك صلاحية');
}
function scope(user) {
  const companyIdValue = companyId(user);
  if (user.role === 'REP') return { companyId: companyIdValue, repId: user.id };
  if (user.role === 'TEAM_MANAGER') return { companyId: companyIdValue, rep: { teamId: user.teamId || '__UNASSIGNED__' } };
  return { companyId: companyIdValue };
}

function asDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400,'تاريخ غير صحيح');
  const d = new Date(value + 'T00:00:00.000Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0,10) !== value) throw new HttpError(400,'تاريخ غير صحيح');
  return d;
}
function requireString(value,label,max=200) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new HttpError(400,'قيمة غير صحيحة: '+label);
  return value.trim();
}
function numericInput(value) {
  // Reject values silently coerced to zero (null, false, '', []).
  // Preserve existing acceptance of finite numbers and numeric strings.
  if(typeof value==='number')return Number.isFinite(value);
  return typeof value==='string' && value.trim().length>0 && Number.isFinite(Number(value));
}
function safeInt(value,label,min=0,max=100000) {
  if(!numericInput(value))throw new HttpError(400,'عدد غير صحيح: '+label);
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400,'عدد غير صحيح: '+label);
  return n;
}
function validateLocation(loc, now=new Date()) {
  const invalidLocation=message=>new HttpError(400,message,'GPS_INVALID');
  if (!loc || typeof loc !== 'object' || Array.isArray(loc)) throw invalidLocation('الموقع مطلوب لإنهاء الجولة');
  const allowed=new Set(['latitude','longitude','accuracy','capturedAt']);
  if(Object.keys(loc).some(key=>!allowed.has(key)))
    throw invalidLocation('حقل موقع غير مسموح');
  if(![loc.latitude,loc.longitude,loc.accuracy].every(numericInput))
    throw invalidLocation('إحداثيات الموقع أو دقته غير مقبولة');
  const latitude = Number(loc.latitude), longitude = Number(loc.longitude), accuracy = Number(loc.accuracy);
  if (![latitude,longitude,accuracy].every(Number.isFinite) || Math.abs(latitude)>90 || Math.abs(longitude)>180 || accuracy<=0 || accuracy>MAX_GPS_ACCURACY_METERS)
    throw invalidLocation('إحداثيات الموقع أو دقته غير مقبولة');
  const capturedAt = new Date(loc.capturedAt);
  const diff = now.getTime()-capturedAt.getTime();
  if (!Number.isFinite(diff) || diff < -60000 || diff > 10*60*1000) throw invalidLocation('يجب التقاط موقع حديث');
  return {latitude,longitude,accuracy,capturedAt};
}
function setCookie(res,token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie',COOKIE+'='+token+'; HttpOnly; SameSite=Strict; Path=/api; Max-Age='+TTL_MS/1000+secure);
}
function clearCookie(res) {
  res.setHeader('Set-Cookie',COOKIE+'=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0'+(process.env.NODE_ENV==='production'?'; Secure':''));
}
function readToken(req) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)'+COOKIE+'=([a-f0-9]{64})(?:;|$)'));
  return m ? m[1] : null;
}
function hashToken(token) { return crypto.createHash('sha256').update(token).digest('hex'); }
function publicUser(user) {
  const {id,name,username,role,companyId,teamId,dailyTarget,annualLeaveBalance}=user;
  return {id,name,username,role,companyId,teamId,dailyTarget,annualLeaveBalance,
    ...(role==='TEAM_MANAGER'&&Array.isArray(user.managedTeamIds)?{managedTeamIds:user.managedTeamIds}:{})};
}
async function authenticate(req,res,next) {
  try {
    const token = readToken(req);
    const session = token ? await prisma.authSession.findUnique({where:{tokenHash:hashToken(token)},
      select:{tokenHash:true,expiresAt:true,activeManagerTeamId:true,
        user:{omit:{passwordHash:true},include:{managedTeams:{select:{teamId:true}}}}}}) : null;
    if (!session || session.expiresAt <= new Date() || !session.user.active) throw new HttpError(401,'يجب تسجيل الدخول');
    if(session.user.role==='TEAM_MANAGER'){
      const ids=session.user.managedTeams.map(link=>link.teamId);
      // Directly created old accounts are kept compatible; the migration
      // backfills a real join record for every existing manager.
      const authorized=ids.length?ids:(session.user.teamId?[session.user.teamId]:[]);
      const selected=authorized.includes(session.activeManagerTeamId)?
        session.activeManagerTeamId:
        authorized.includes(session.user.teamId)?session.user.teamId:authorized[0]||null;
      // The selected team is server-verified on every request. Never trust
      // a browser-selected teamId without verifying its active assignment.
      req.user={...session.user,teamId:selected,managedTeamIds:authorized};
    }else req.user=session.user;
    req.sessionHash = session.tokenHash;
    next();
  } catch (err) { next(err); }
}
async function login(req,res) {
  const username=requireString(req.body?.username,'username',150);
  const password=req.body?.password;
  if(typeof password!=='string'||password.length>256)throw new HttpError(400,'بيانات تسجيل الدخول غير صحيحة');
  const source=String(req.ip),key=source+':'+username.toLowerCase(),now=Date.now();
  if(!identityAttempts.allowed(key,now)||!sourceAttempts.allowed(source,now)||
      activeLoginChecks.size>=MAX_CONCURRENT_LOGIN_CHECKS||activeLoginChecks.has(key))
    throw new HttpError(429,'محاولات كثيرة؛ حاول لاحقاً');
  activeLoginChecks.add(key);
  try{
    const user=await prisma.user.findUnique({where:{username}});
    // Unknown or inactive accounts still do equivalent password work.
    const dummyHash='scrypt$16384$8$1$'+'0'.repeat(32)+'$'+'0'.repeat(128);
    const matches=await verifyPasswordAsync(password,user?.active?user.passwordHash:dummyHash);
    const checkedAt=Date.now();
    // Other concurrent identities from the same source may have hit its limit.
    if(!identityAttempts.allowed(key,checkedAt)||!sourceAttempts.allowed(source,checkedAt))
      throw new HttpError(429,'محاولات كثيرة؛ حاول لاحقاً');
    if(!user?.active||!matches){
      identityAttempts.failed(key,checkedAt);
      sourceAttempts.failed(source,checkedAt);
      throw new HttpError(401,'اسم المستخدم أو كلمة المرور غير صحيحة');
    }
    identityAttempts.succeeded(key);
    const token=crypto.randomBytes(32).toString('hex');
    // Session creation and security audit must succeed or fail together.
    await prisma.$transaction(async(tx)=>{
      await tx.authSession.create({data:{tokenHash:hashToken(token),userId:user.id,expiresAt:new Date(now+TTL_MS)}});
      await tx.auditLog.create({data:{companyId:user.companyId||null,actorId:user.id,
        action:'LOGIN',entity:'SESSION'}});
    });
    setCookie(res,token);
    res.json({user:publicUser(user)});
  }finally{activeLoginChecks.delete(key);}
}
async function logout(req,res) {
  await prisma.$transaction(async(tx)=>{
    const revoked=await tx.authSession.deleteMany({where:{tokenHash:req.sessionHash}});
    if(revoked.count){
      await tx.auditLog.create({data:{companyId:req.user.companyId||null,actorId:req.user.id,
        action:'LOGOUT',entity:'SESSION'}});
    }
  });
  clearCookie(res);
  res.json({success:true});
}

module.exports={prisma,login,logout,authenticate,hashPassword,verifyPassword,verifyPasswordAsync,
  HttpError,requireRole,companyId,scope,visitScope,asDate,requireString,safeInt,validateLocation,publicUser,
  parseMaxGpsAccuracy,MAX_GPS_ACCURACY_METERS};
