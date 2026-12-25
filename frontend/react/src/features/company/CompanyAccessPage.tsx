import {useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {labels} from '../../lib/appHelpers';
import {useData} from '../../lib/dataHooks';
import {CompanyLegacyHead} from './CompanyUi';
import {CompanyModal} from './CompanyModal';
import {CompanyEditRep,CompanyCreateUser,Users} from '../users/Users';

function CompanyAccessPage({refresh,done,navigateTo}:Any){
  const {data:staff,error}=useData('/users',refresh);
  const {data:teams}=useData('/teams',refresh);
  const [search,setSearch]=useState('');
  const [roleFilter,setRoleFilter]=useState('all');
  const [statusFilter,setStatusFilter]=useState('all');
  const [visibleCount,setVisibleCount]=useState(20);
  const [editingId,setEditingId]=useState<string|null>(null);
  const [editorOpen,setEditorOpen]=useState(false);
  const teamNames=new Map<string,string>((teams||[]).map((team:Any)=>
    [String(team.id),String(team.name||'')]));
  const employeeTeams=(employee:Any)=>{
    const managed=employee.role==='TEAM_MANAGER'?(employee.managedTeams||[]):[];
    const ids=managed.length?managed.map((link:Any)=>link.teamId):[employee.teamId];
    return ids.map((id:Any)=>teamNames.get(String(id||''))).filter(Boolean).join('، ')||'—';
  };
  const normalized=search.trim().toLocaleLowerCase();
  const rows=(staff||[]).filter((employee:Any)=>{
    if(roleFilter!=='all'&&employee.role!==roleFilter)return false;
    if(statusFilter==='active'&&!employee.active)return false;
    if(statusFilter==='inactive'&&employee.active)return false;
    return !normalized||[employee.name,employee.username,
      labels[employee.role]||employee.role,employeeTeams(employee)]
      .some(value=>String(value||'').toLocaleLowerCase().includes(normalized));
  });
  const pageRows=rows.slice(0,visibleCount);
  const remaining=rows.length-pageRows.length;
  const resetFilters=()=>{
    setSearch('');setRoleFilter('all');setStatusFilter('all');setVisibleCount(20);
  };
  const roles=['COMPANY_ADMIN','TEAM_MANAGER','REP','SALES_MANAGER','PRODUCT_MANAGER'];
  const showEditor=(id:string|null)=>{setEditingId(id);setEditorOpen(true);};
  const closeEditor=()=>{setEditorOpen(false);setEditingId(null);};
  return <div className="company-access-page">
    <CompanyLegacyHead title="الأدوار والموظفون"
      subtitle="عرض الصلاحيات الأساسية وإدارة حسابات موظفي الشركة"
      actions={<div className="button-group"><button className="outline-button" type="button" onClick={()=>navigateTo('sales')}>إدارة المبيعات</button><button className="primary-button" type="button"
        onClick={()=>showEditor(null)}>+ إضافة موظف</button></div>}/>
    {error&&<Notice kind="error">{error}</Notice>}
    <nav className="company-cycle-quick-nav company-access-quick-nav" aria-label="أقسام الأدوار والموظفين">
      <a href="#company-access-roles">الأدوار</a>
      <a href="#company-access-staff">الموظفون</a>
    </nav>
    <Notice>النظام الحالي يعتمد صلاحيات مدير الشركة ومدير الفريق والمندوب ومدير المبيعات ومدير المنتج.
      يمكن إنشاء حساب مدير منتج أو مدير مبيعات مباشرةً من إضافة موظف. الأدوار المخصصة بصلاحيات حرة من V2
      غير مدعومة ولا نعرض خيار إنشاء دور وهمي.</Notice>
    <section id="company-access-roles" className="company-access-roles-section" aria-labelledby="company-access-roles-title">
      <div className="section-heading"><div><h3 id="company-access-roles-title">الأدوار</h3>
        <p>الأدوار الثابتة المتاحة وعدد الحسابات المرتبطة بكل دور</p></div></div>
      <div className="company-access-role-grid">
        <div className="table-wrap"><table className="v2-table company-access-roles-table"
          aria-label="الأدوار المتاحة في الشركة">
          <thead><tr><th>الدور</th><th>عدد الموظفين</th><th>نوع الصلاحيات</th></tr></thead>
          <tbody>{roles.map(role=><tr key={role}>
            <td><strong>{labels[role]}</strong></td>
            <td>{(staff||[]).filter((employee:Any)=>employee.role===role).length} حساب</td>
            <td>{role==='SALES_MANAGER'?'دور ثابت، إدارته من المبيعات':'دور ثابت بصلاحيات النظام'}</td>
          </tr>)}</tbody>
        </table></div>
      </div>
    </section>
    <section id="company-access-staff" className="dashboard-card company-access-staff">
      <div className="card-heading"><div><h3>الموظفون</h3>
        <p>أسماء المستخدمين والأدوار والحالة الحالية</p></div>
        <strong>{rows.length} موظف</strong></div>
      <label className="company-access-search"><span>البحث عن موظف</span>
        <input type="search" value={search} onChange={e=>{setSearch(e.target.value);setVisibleCount(20);}}
          placeholder="الاسم أو اسم الدخول أو الدور أو الفريق"/></label>
      <div className="company-access-filters">
        <label className="company-access-filter"><span>الدور</span>
          <select value={roleFilter} onChange={e=>{setRoleFilter(e.target.value);setVisibleCount(20);}}>
            <option value="all">كل الأدوار</option>
            {roles.map(role=><option key={role} value={role}>{labels[role]}</option>)}
          </select></label>
        <label className="company-access-filter"><span>الحالة</span>
          <select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setVisibleCount(20);}}>
            <option value="all">كل الحالات</option>
            <option value="active">نشط</option><option value="inactive">موقوف</option>
          </select></label>
        <button className="outline-button company-access-reset" type="button"
          disabled={!search&&roleFilter==='all'&&statusFilter==='all'}
          onClick={resetFilters}>مسح الفلاتر</button>
      </div>
      {!staff&&!error?<Empty text="جارٍ تحميل الموظفين..."/>:
        !rows.length?<Empty text="لا يوجد موظفون مطابقون للبحث"/>:
        <><div className="table-wrap"><table className="v2-table company-access-table">
          <thead><tr><th>الاسم</th><th>اسم الدخول</th><th>الدور</th>
            <th>الفريق</th><th>الحالة</th><th>إدارة</th></tr></thead>
          <tbody>{pageRows.map((employee:Any)=><tr key={employee.id}>
            <td><strong>{employee.name}</strong></td>
            <td><bdi>{employee.username}</bdi></td>
            <td>{labels[employee.role]||employee.role}</td>
            <td>{employeeTeams(employee)}</td>
            <td><span className={'company-staff-status '+(employee.active?'active':'inactive')}>
              {employee.active?'نشط':'موقوف'}</span></td>
            <td>{['REP','TEAM_MANAGER'].includes(employee.role)?
              <button type="button" className="outline-button"
                onClick={()=>showEditor(employee.id)}>تعديل</button>:
              employee.role==='SALES_MANAGER'?<button type="button" className="outline-button" onClick={()=>navigateTo('sales')}>إدارة الحساب</button>:<span>من إدارة الشركات</span>}</td>
          </tr>)}</tbody>
        </table></div>
        <div className="company-access-pagination">
          <span>عرض {pageRows.length} من أصل {rows.length} موظف</span>
          {remaining>0&&<button className="outline-button" type="button"
            onClick={()=>setVisibleCount(count=>count+20)}>عرض المزيد ({remaining} متبقٍ)</button>}
        </div></>}
    </section>
    {editorOpen&&!editingId&&<CompanyCreateUser refresh={refresh} onClose={closeEditor}
      done={()=>{closeEditor();done();}}/>}
    {editorOpen&&editingId&&(staff||[]).some((employee:Any)=>employee.id===editingId&&employee.role==='REP')&&
      <CompanyEditRep key={editingId} repId={editingId} refresh={refresh} onClose={closeEditor}
        done={()=>{closeEditor();done();}}/>}
    <CompanyModal open={editorOpen&&Boolean(editingId)&&!(staff||[]).some((employee:Any)=>employee.id===editingId&&employee.role==='REP')} title="تعديل الموظف"
      onClose={closeEditor} wide variant="company-staff-editor-modal">
      <div className="company-embedded-v2 company-access-editor">
        <Users key={editingId||'new'} refresh={refresh}
          done={()=>{closeEditor();done();}}
          canCreate={true} initialEditId={editingId} editorOnly={true}/>
      </div>
    </CompanyModal>
  </div>;
}

export {CompanyAccessPage};
