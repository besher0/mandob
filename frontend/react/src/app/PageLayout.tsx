import {SalesManagerIcon} from '../SalesManagerIcon';
import '../sales-manager.css';
import {useEffect,useState} from 'react';
import {Outlet,useLocation,useNavigate} from 'react-router-dom';
import {ThemeIcon as ManagerThemeIcon} from '../ManagerDashboardThemeIcon';
import {routePath} from '../routing.mjs';
import type {Any} from '../lib/legacyTypes';
import {labels} from '../lib/appHelpers';
import {useData} from '../lib/dataHooks';
import {managerInitials} from '../features/manager/ManagerUi';
import {menus} from './menus';

function PageLayout({user,revision,onLogout,onRefresh}:Any){
  const location=useLocation();
  const navigate=useNavigate();
  const [companyGovernorate,setCompanyGovernorate]=useState('all');
  const [repAlertsOpen,setRepAlertsOpen]=useState(false);
  const menu=menus[user.role]||[];
  const section=menu.find(([key])=>location.pathname===routePath(user.role,key))?.[0]||
    (user.role==='SUPER_ADMIN'?'companies':'dashboard');
  function navigateTo(key:string,query?:Record<string,string|undefined>){
    if(key==='__refresh__')return;
    navigate(routePath(user.role,key,query));
  }
  const title=menu.find(x=>x[0]===section)?.[1]||'لوحة التحكم';
  useEffect(()=>setRepAlertsOpen(false),[section]);
  const {data:managerAssignments}=useData(
    user.role==='TEAM_MANAGER'?'/manager/assigned-teams':null,revision);
  const effectiveUser=user.role==='TEAM_MANAGER'&&managerAssignments?
    {...user,teamId:managerAssignments.activeTeamId}:user;
  const {data:managerDashboard}=useData(user.role==='TEAM_MANAGER'?'/dashboard':null,revision);
  // Dashboard already returns scoped report and pending-leave counts.
  // The actual list is fetched only by the corresponding page.
  const {data:managerSettings}=useData(user.role==='TEAM_MANAGER'?'/settings':null,revision);
  const {data:managerAreas}=useData(user.role==='TEAM_MANAGER'?'/areas':null,revision);
  const {data:companyAreas}=useData(user.role==='COMPANY_ADMIN'?'/areas':null,revision);
  const {data:companyProvinces}=useData(user.role==='COMPANY_ADMIN'?'/provinces':null,revision);
  const {data:companySettings}=useData(user.role==='COMPANY_ADMIN'?'/settings':null,revision);
  // The original REP shell has only four primary tabs. Keep secondary routes
  // protected and bookmarkable, but open them from their contextual entrypoints.
  const visibleMenu=user.role==='REP'?menu.filter(([key]:[string,string])=>
    ['dashboard','analytics','reports','profile'].includes(key)):
    user.role==='TEAM_MANAGER'?menu.filter(([key]:[string,string])=>key!=='area-coverage'):
    user.role==='COMPANY_ADMIN'?menu.filter(([key]:[string,string])=>
      ['dashboard','governorates','teams','users','areas','doctors','pharmacies','hospitals',
        'coverage','sales','cycles','settings','access','products','visits','reports','leaves'].includes(key)):menu;
  const managerIcons:Record<string,string>={
    dashboard:'⌂',users:'♙',teams:'▦',areas:'▤',doctors:'♙',pharmacies:'✚',hospitals:'▤',
    visits:'⊙',leaves:'☼',reports:'▥',frequency:'◴',products:'▣',settings:'⚙','area-coverage':'◎'
  };
  const companyIcons:Record<string,string>={
    dashboard:'⌂',governorates:'▦',teams:'▦',users:'♙',areas:'▤',doctors:'♙',pharmacies:'✚',
    hospitals:'▤',coverage:'◔',sales:'▣',cycles:'◴',settings:'⚙',access:'♙',products:'▣',visits:'⊙',reports:'▥',leaves:'☼'
  };
  if(user.role==='SALES_MANAGER')return <div className="sales-manager-shell" dir="rtl">
    <aside className="sales-manager-sidebar">
      <div className="sales-manager-brand"><span className="sales-manager-logo">i</span><div><strong>idm</strong><small>إدارة المبيعات</small></div></div>
      <nav aria-label="إدارة المبيعات">{visibleMenu.map(([key,label]:[string,string])=><button key={key} type="button" aria-current={section===key?'page':undefined} className={section===key?'active':''} onClick={()=>navigateTo(key)}><SalesManagerIcon name={key}/><span>{label}</span></button>)}</nav>
      <div className="sales-manager-profile"><strong>{user.name}</strong><small>مدير المبيعات</small><button type="button" onClick={onLogout}>تسجيل الخروج</button></div>
    </aside>
    <main className="sales-manager-main"><header className="sales-manager-topbar"><h1>{title}</h1><p>{user.name} — مدير المبيعات</p></header>
      <Outlet context={{user,revision,refresh:onRefresh,navigateTo,onLogout,companyGovernorate}}/>
    </main>
  </div>;
  if(user.role==='COMPANY_ADMIN'){
    const governorates:string[]=[...new Set<string>([
      ...(companyProvinces||[]).map((province:Any)=>String(province.name||'').trim()),
      ...(companyAreas||[]).map((area:Any)=>String(area.city||'').trim())
    ].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ar'));
    const cycleStart=companySettings?.cycleStart?.slice(0,10);
    const cycleEnd=companySettings?.cycleEnd?.slice(0,10);
    return <div className="company-legacy-shell">
      <aside className="company-sidebar">
        <div className="company-brand">
          <div className="company-logo">i</div>
          <div className="company-brand-text"><strong>idm</strong><span>مدير الشركة</span></div>
        </div>
        <nav className="sidebar-nav">{visibleMenu.map(([key,label])=>
          <button key={key} className={'nav-item '+(section===key?'active':'')} type="button"
            onClick={()=>navigateTo(key)}>
            <span className="nav-icon">{companyIcons[key]||'•'}</span><span>{label}</span>
          </button>)}</nav>
        <div className="sidebar-bottom">
          <div className="manager-profile"><div className="manager-avatar">{managerInitials(user.name)}</div>
            <div className="company-manager-copy"><strong>{user.name}</strong><span>مدير الشركة</span></div>
            <button className="company-logout" type="button" onClick={onLogout}>خروج</button>
          </div>
        </div>
      </aside>
      <main className="company-main-content">
        <header className="company-topbar">
          <div><h1>{title}</h1><p>{section==='dashboard'?'نظرة عامة على أداء الشركة':
            section==='governorates'?'متابعة وإدارة أداء الشركة حسب المحافظة':
            section==='teams'?'إدارة الفرق ومدراء الفرق':
            section==='users'?'إدارة مندوبي الشركة':
            section==='areas'?'إدارة المناطق ومجموعاتها':
            section==='coverage'?'متابعة التغطية حسب الفريق والمنطقة':
            section==='sales'?'إدارة طلبات المبيعات والوكلاء ومراجعة الطلبات':
            section==='doctors'?'إدارة أطباء المحافظة':
            section==='pharmacies'?'إدارة صيدليات المحافظة':
            section==='hospitals'?'إدارة مشافي المحافظة':
            section==='visits'?'متابعة جولات مندوبي الشركة':
            section==='leaves'?'مراجعة طلبات الإجازة':
            section==='reports'?'تقارير الأداء والزيارات والتغطية':
            section==='cycles'?'دورة العمل والتكرارات وأيام العمل':
            section==='access'?'الأدوار وحسابات الموظفين':
            section==='products'?'مخزون العينات وتوزيعها على مدراء الفرق':
            'إعدادات العمل الخاصة بالشركة'}</p></div>
          <div className="topbar-actions">
            <button className="responsive-logout" type="button" onClick={onLogout} aria-label="تسجيل الخروج">تسجيل الخروج</button>
            <label className="governorate-filter"><span>المحافظة</span>
              <select value={companyGovernorate} onChange={e=>{const next=e.target.value;setCompanyGovernorate(next);
                if(section==='governorates'&&next==='all')navigateTo('governorates');}}>
                <option value="all">كل المحافظات</option>
                {governorates.map(city=><option key={city} value={city}>{city}</option>)}
              </select></label>
            <div className="company-cycle-pill"><span>السايكل</span>
              <b>{cycleStart&&cycleEnd?cycleStart+' — '+cycleEnd:'غير محدد'}</b></div>
            <button className="notification-button" type="button" onClick={onRefresh} title="تحديث البيانات">↻</button>
          </div>
        </header>
        <div className="company-content">
          <Outlet context={{user,revision,refresh:onRefresh,navigateTo,onLogout,companyGovernorate}}/>
        </div>
      </main>
      <nav className="company-mobile-nav" aria-label="تنقل مدير الشركة">
        {visibleMenu.map(([key,label]:[string,string])=><button key={key} type="button"
          className={section===key?'active':''} onClick={()=>navigateTo(key)}>
          <span>{companyIcons[key]||'•'}</span><small>{label}</small>
        </button>)}
      </nav>
    </div>;
  }
  if(user.role==='TEAM_MANAGER'){
    const countFor=(key:string)=>{
      if(key==='users')return managerDashboard?.reps;
      if(key==='visits')return managerDashboard?.visits;
      if(key==='reports')return managerDashboard?.reports;
      if(key==='leaves')return managerDashboard?.pendingLeaves;
      return undefined;
    };
    const cycleStart=managerSettings?.cycleStart?.slice(0,10);
    const cycleEnd=managerSettings?.cycleEnd?.slice(0,10);
    const managerGovernorates=[...new Set((managerAreas||[]).map((area:Any)=>
      String(area.city||'').trim()).filter(Boolean))];
    const managerGovernorate=managerGovernorates.length?
      managerGovernorates.join('، '):'غير محددة';
    const managedTeamNames=(managerAssignments?.teams||[])
      .map((row:Any)=>row.name).filter(Boolean).join('، ');
    return <div className="layout manager-layout manager-legacy-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">i</div>
          <div><h2>idm</h2><p>إدارة فرقك الميدانية</p></div>
        </div>
        <div className="menu">{visibleMenu.map(([key,label])=><button key={key} type="button"
          className={section===key?'active':''} onClick={()=>navigateTo(key)}>
          <span><span className="manager-menu-icon" aria-hidden="true">
            <ManagerThemeIcon name={({users:'team',visits:'tours',frequency:'analytics',
              'area-coverage':'areas'} as Record<string,string>)[key]||key} size={21}/>
          </span><b>{label}</b></span>
          {countFor(key)!==undefined&&<span className="count">{countFor(key)}</span>}
        </button>)}</div>
        <div className="manager-card">
          <div className="avatar">{managerInitials(user.name)}</div>
          <div className="manager-card-copy"><b>{user.name}</b><small>مدير فريق</small></div>
          <button className="manager-logout" type="button" onClick={onLogout}>خروج</button>
        </div>
      </aside>
      <main className="manager-main">
        <header className="topbar">
          <div><h1>{section==='dashboard'?'لوحة مدير الفريق':title}</h1>
            <p><b>{managedTeamNames||'متابعة الفرق المسندة إليك'}</b>
              {cycleStart&&cycleEnd?' — دورة '+cycleStart+' — '+cycleEnd:''}
              {managerGovernorate!=='غير محددة'?' • '+managerGovernorate:''}</p></div>
          <div className="top-actions">
            <button className="responsive-logout" type="button" onClick={onLogout} aria-label="تسجيل الخروج">تسجيل الخروج</button>
            <button className="icon-btn" type="button" aria-label="طلبات الإجازة المعلقة"
              onClick={()=>navigateTo('leaves')} title="طلبات تحتاج قرارك">
              🔔 {managerDashboard?.pendingLeaves?
                <span className="manager-notification-count">{managerDashboard.pendingLeaves}</span>:null}
            </button>
            <button className="manager-top-refresh" type="button" onClick={onRefresh}>↻ تحديث</button>
          </div>
        </header>
        <div className="content"><Outlet context={{user:effectiveUser,revision,refresh:onRefresh,navigateTo,onLogout,companyGovernorate}}/></div>
      </main>
      <nav className="mobile-nav" aria-label="التنقل الرئيسي لمدير الفريق">
        {[
          ['dashboard','▦','الرئيسية'],['users','👥','المندوبين'],
          ['reports','📄','التقارير'],['frequency','📊','التحليلات']
        ].map(([key,icon,label])=><button key={key} type="button"
          className={section===key?'active':''} onClick={()=>navigateTo(key)}>
          <span>{icon}</span><small>{label}</small>
        </button>)}
      </nav>
    </div>;
  }
  const layoutClass=user.role==='REP'?'layout rep-layout':
    user.role==='TEAM_MANAGER'?'layout manager-layout':
    user.role==='SALES_MANAGER'?'layout company-legacy-shell':'layout admin-v2-shell';
  return <div className={layoutClass}>
    <aside className="sidebar"><div className="brand">
      <span className="brand-symbol">i</span>
      <div><strong>{user.role==='TEAM_MANAGER'?'idm':'idm'}</strong>
        <small>{user.role==='TEAM_MANAGER'?'إدارة فريق المندوبين':user.role==='REP'?'Medical Representatives':labels[user.role]}</small></div></div>
      <div className="side-label">القائمة الرئيسية</div>
      <nav>{visibleMenu.map(([key,label])=><button key={key} type="button" className={section===key?'active':''}
        onClick={()=>navigateTo(key)}>
        {user.role==='TEAM_MANAGER'&&<span className="manager-nav-icon" aria-hidden="true">{managerIcons[key]||'•'}</span>}
        {user.role!=='REP'&&<span className="admin-nav-icon" aria-hidden="true">▣</span>}
        <span>{label}</span>
      </button>)}</nav>
      <div className="side-footer">
        {user.role==='TEAM_MANAGER'&&<span className="manager-footer-avatar">
          {user.name.split(/\s+/).filter(Boolean).slice(0,2).map((x:string)=>x[0]).join('')||'م'}
        </span>}
        <div className="side-user-copy"><strong>{user.name}</strong><small>{labels[user.role]}</small></div>
        <button type="button" className="btn outline" onClick={onLogout}>تسجيل الخروج</button>
      </div>
    </aside>
    <main className="main">
      {user.role==='REP'?<header className="topbar rep-classic-topbar">
        <div className="rep-header-brand">
          <span className="rep-header-logo" aria-hidden="true">i</span>
          <span className="rep-header-copy"><strong>idm</strong>
            <small>{section==='dashboard'?'المساعد اليومي':title}</small></span>
        </div>
        <div className="rep-header-notifications">
          <button type="button" className="rep-header-bell" aria-label="عرض التنبيهات المهمة"
            aria-expanded={repAlertsOpen} onClick={()=>setRepAlertsOpen(v=>!v)}>🔔</button>
          {repAlertsOpen&&<div className="rep-header-alert-panel">
            <strong>تنبيهات مهمة</strong>
            <button type="button" onClick={()=>{setRepAlertsOpen(false);
              navigateTo('analysis-detail',{kind:'aDoctors'});}}>أطباء A غير المزارين</button>
            <button type="button" onClick={()=>{setRepAlertsOpen(false);
              navigateTo('analysis-detail',{kind:'coverage'});}}>تغطية المناطق</button>
          </div>}
        </div>
      </header>:<header className="topbar"><div>
        <h1>{title}</h1><p>نظام متابعة المندوبين والفرق الطبية</p></div>
        <div className="top-actions">
          <button className="responsive-logout" type="button" onClick={onLogout} aria-label="تسجيل الخروج">تسجيل الخروج</button>
            <button className="admin-top-refresh" type="button" onClick={onRefresh}>↻ تحديث</button>
          <span className="avatar">{user.name.slice(0,1)}</span>
        </div>
      </header>}
      <div className="page">
        <Outlet context={{user,revision,refresh:onRefresh,navigateTo,onLogout,companyGovernorate}}/>
      </div>
    </main>
    {user.role==='REP'&&<>
      {section!=='new-visit'&&<button type="button" className="rep-tour-fab"
        onClick={()=>navigateTo('new-visit',section==='doctors'?{type:'DOCTOR'}:
          section==='pharmacies'?{type:'PHARMACY'}:section==='hospitals'?{type:'HOSPITAL'}:undefined)}
        aria-label="ابدأ جولة جديدة">
        <span aria-hidden="true">▶</span> {section==='doctors'?'جولة أطباء':
          section==='pharmacies'?'جولة صيدليات':
          section==='hospitals'?'جولة مشافي':'ابدأ جولة'}
      </button>}
      <nav className="rep-bottom-nav" aria-label="التنقل الرئيسي للمندوب">
        {[
          {id:'dashboard',icon:'home',label:'الرئيسية'},
          {id:'analytics',icon:'analytics',label:'التحليل'},
          {id:'reports',icon:'reports',label:'التقارير'},
          {id:'profile',icon:'account',label:'حسابي'}
        ].map(item=><button key={item.id} type="button"
          className={section===item.id?'active':''}
          aria-current={section===item.id?'page':undefined}
          onClick={()=>navigateTo(item.id)}>
          <span className="rep-nav-icon rep-nav-theme-icon" aria-hidden="true"
            style={{mask:'url(/icons/'+item.icon+'.svg) center / contain no-repeat',
              WebkitMask:'url(/icons/'+item.icon+'.svg) center / contain no-repeat'}}/>
          <span>{item.label}</span>
        </button>)}
      </nav>
    </>}
  </div>;
}

export {PageLayout};
