import {ThemeIcon} from '../../ManagerDashboardThemeIcon';
import React,{useState} from 'react';
import {Navigate,useSearchParams} from 'react-router-dom';
import {Section,Notice,Empty,TextInput,Form} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {post,patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {CompanyLegacyHead} from './CompanyUi';
import {routePath} from '../../routing.mjs';
import {Products} from '../products/Products';

function CompanySpecialtyCatalog({refresh,done}:Any){
  const {data,error}=useData('/specialties/catalog',refresh);
  const [editingId,setEditingId]=useState('');
  const editing=data?.items?.find((item:Any)=>item.id===editingId);
  const [search,setSearch]=useState('');
  const rows=(data?.items||[]).filter((item:Any)=>item.name.includes(search.trim()));
  return <Section title="الاختصاصات الطبية">
    <p className="muted">اعرض اختصاصات الشركة وأضف أو عدّل الاختصاصات المسجلة باسم الشركة.
      الاختصاصات الافتراضية أو المستخرجة من سجلات الأطباء تظهر للعرض فقط،
      وتغيير الاختصاص المضاف يحدّث ارتباطاته الحالية ضمن الشركة.</p>
    {error&&<Notice kind="error">{error}</Notice>}
    <label className="field company-catalog-search">البحث بالاختصاص
      <input value={search} onChange={event=>setSearch(event.target.value)}
        placeholder="ابحث باسم الاختصاص"/>
    </label>
    {!data&&!error?<Empty text="جارٍ تحميل الاختصاصات..."/>:
      <div className="table-wrap"><table className="v2-table">
        <thead><tr><th>الاختصاص</th><th>النوع</th><th>الإجراء</th></tr></thead>
        <tbody>{rows.map((item:Any)=><tr key={item.id||item.name}>
          <td><strong>{item.name}</strong></td>
          <td>{item.editable?'اختصاص مضاف للشركة':'افتراضي أو مستخدم في البيانات'}</td>
          <td>{item.editable?<button className="btn small" type="button"
            onClick={()=>setEditingId(item.id)}>تعديل</button>:
            <span className="muted">عرض فقط</span>}</td>
        </tr>)}</tbody>
      </table>{!rows.length&&<Empty text="لا توجد اختصاصات مطابقة للبحث"/>}</div>}
    {data&&<p className="muted">عدد الاختصاصات المتاحة: {data.items.length}</p>}
    {editing&&<div className="company-catalog-add" key={editing.id}>
      <h3>تعديل الاختصاص: {editing.name}</h3>
      <Form onSave={async(fd:FormData)=>{
        const name=val(fd,'name').trim();
        if(!name)throw Error('اكتب اسم الاختصاص');
        await patch('/specialties/'+encodeURIComponent(editing.id),{name});
        setEditingId('');done();
      }}>
        <TextInput name="name" label="الاسم الجديد" defaultValue={editing.name}/>
      </Form>
      <button type="button" className="btn outline"
        onClick={()=>setEditingId('')}>إلغاء التعديل</button>
    </div>}
    <div className="company-catalog-add">
      <h3>إضافة اختصاص جديد</h3>
      <Form onSave={async(fd:FormData)=>{
        const name=val(fd,'name').trim();
        if(!name)throw Error('اكتب اسم الاختصاص');
        if((data?.items||[]).some((item:Any)=>
          item.name.trim().toLocaleLowerCase('ar')===name.toLocaleLowerCase('ar')))
          throw Error('الاختصاص موجود مسبقاً في القائمة');
        await post('/specialties',{name});
        done();
      }}>
        <TextInput name="name" label="اسم الاختصاص" placeholder="مثال: أمراض صدرية"/>
      </Form>
    </div>
  </Section>;
}

function CompanySettingsPage({refresh,done,user}:Any){
  const [params,setParams]=useSearchParams();
  const requested=params.get('tab');
  const tab=['general','specialties','products','stock'].includes(requested||'')?
    requested:'general';
  const tabs:[string,string][]= [
    ['general','إعدادات الشركة'],['specialties','الاختصاصات'],
    ['products','الأصناف']
  ];
  const {data,error}=useData('/settings',refresh);
  const [busy,setBusy]=useState(false),[saveError,setSaveError]=useState(''),[saved,setSaved]=useState(false);
  const formId='company-settings-form';
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(busy)return;setBusy(true);setSaveError('');setSaved(false);
    try{
      const fd=new FormData(event.currentTarget);
      await patch('/settings',{
        annualLeaveBalance:Number(val(fd,'annualLeaveBalance')),
        targetACoverage:Number(val(fd,'targetACoverage')),
        managerInstructions:val(fd,'managerInstructions')||null
      });
      setSaved(true);done();
    }catch(e:Any){setSaveError(e.message||'تعذر حفظ الإعدادات');}
    finally{setBusy(false);}
  }
  if(tab==='stock')return <Navigate to={routePath(user.role,'products')} replace/>;
  return <div className="company-settings-page company-settings-legacy">
    <CompanyLegacyHead title="الإعدادات" subtitle="الإعدادات والاختصاصات والأصناف"
      actions={tab==='general'?<a className="primary-button company-cycle-edit-link"
        href="#company-settings-editor"
        onClick={()=>document.getElementById('company-settings-editor')?.setAttribute('open','')}>
        تعديل إعدادات الشركة</a>:null}/>
    {error&&<Notice kind="error">{error}</Notice>}
    {saveError&&<Notice kind="error">{saveError}</Notice>}
    {saved&&<Notice kind="success">تم حفظ الإعدادات بنجاح</Notice>}
    <nav className="company-catalog-nav company-settings-tabs" aria-label="تبويبات الإعدادات">
      {tabs.map(([id,label])=><button key={id} type="button"
        className={'company-catalog-tab'+(tab===id?' active':'')}
        aria-current={tab===id?'page':undefined}
        onClick={()=>setParams({tab:id})}>{label}</button>)}
    </nav>
    {tab==='specialties'&&<CompanySpecialtyCatalog refresh={refresh} done={done}/>}
    {tab==='products'&&<Products refresh={refresh} done={done} showStock={false}/>}
    {tab==='general'&&data&&<section className="company-cycle-overview company-settings-v2-overview"
      aria-labelledby="company-settings-overview-title">
      <div className="section-heading"><div>
        <h3 id="company-settings-overview-title">الإعدادات الحالية</h3>
        <p>القيم المحفوظة فعليًا لدى الشركة</p>
      </div></div>
      <div className="table-wrap"><table className="v2-table company-settings-summary-table">
        <thead><tr><th>الإعداد</th><th>القيمة الحالية</th></tr></thead>
        <tbody>
          <tr><td>هدف تغطية أطباء A</td><td>{data.targetACoverage??80}%</td></tr>
          <tr><td>رصيد الإجازات السنوي الافتراضي</td><td>{data.annualLeaveBalance??12} يوم</td></tr>
          <tr><td>الهدف اليومي للمندوب</td><td>8 زيارات (افتراضي؛ قابل للتخصيص لكل مندوب)</td></tr>
          <tr><td>تعليمات المدير الافتراضية</td><td className="company-settings-long-value">
            {data.managerInstructions||'لا توجد تعليمات افتراضية'}</td></tr>
        </tbody>
      </table></div>
    </section>}
    {tab==='general'&&data&&<details id="company-settings-editor" className="company-v2-cycle-editor">
      <summary>تعديل الأهداف والتعليمات وإعدادات المندوبين</summary>
      <div className="company-v2-cycle-editor-body">
    {data&&<nav className="company-cycle-quick-nav company-settings-quick-nav" aria-label="أقسام إعدادات الشركة">
      <a href="#company-cycle-coverage">الخطة والتغطية</a>
      <a href="#company-general-instructions">تعليمات المدير</a>
      <a href="#company-rep-defaults">إعدادات المندوبين</a>
    </nav>}
    {data&&<form id={formId} className="settings-layout" onSubmit={submit}>
      <section className="settings-card" id="company-cycle-coverage"><div className="settings-card-heading">
        <div className="settings-icon"><ThemeIcon name="target" size={21}/></div>
        <div><h3>الخطة والأصناف</h3><p>الهدف المطلوب لأطباء A والتعليمات الافتراضية للمندوبين</p></div>
      </div>
        <div className="settings-fields">
          <label className="settings-field"><span>هدف تغطية أطباء A</span>
            <div className="input-with-unit"><input name="targetACoverage" type="number"
              min="0" max="100" defaultValue={data.targetACoverage??80}/><span>%</span></div>
            <small>نسبة أطباء A المطلوب زيارتهم مرة واحدة على الأقل خلال السايكل.</small>
          </label>
        </div>
      </section>
      <section className="settings-card" id="company-general-instructions">
        <div className="settings-card-heading"><div className="settings-icon"><ThemeIcon name="edit" size={21}/></div>
          <div><h3>تعليمات المدير</h3><p>التعليمات الافتراضية التي تظهر للمندوبين</p></div>
        </div>
        <div className="settings-fields">
          <label className="settings-field"><span>تعليمات المدير الافتراضية</span>
            <textarea name="managerInstructions" maxLength={1000} rows={4}
              defaultValue={data.managerInstructions||''}
              placeholder="التعليمات التي تظهر للمندوبين دون تعليمات خاصة بفريقهم"/>
          </label>
        </div>
      </section>
      <section className="settings-card" id="company-rep-defaults"><div className="settings-card-heading"><div className="settings-icon"><ThemeIcon name="team" size={21}/></div>
        <div><h3>إعدادات المندوبين الافتراضية</h3><p>القيم التي يتم اعتمادها عند إدارة حسابات المندوبين</p></div></div>
        <div className="settings-fields two-columns">
          <label className="settings-field"><span>الهدف اليومي الافتراضي</span>
            <div className="input-with-unit"><input value="8" disabled/><span>زيارات / يوم</span></div>
            <small>يمكن تعديل رصيد كل مندوب من صفحة المندوبين.</small></label>
          <label className="settings-field"><span>رصيد الإجازات السنوي</span>
            <div className="input-with-unit"><input name="annualLeaveBalance" type="number" min="0" max="365"
              defaultValue={data.annualLeaveBalance}/><span>يوم</span></div></label>
        </div>

      </section>
      <div className="company-v2-cycle-actions">
        <button className="primary-button" type="submit" disabled={busy||!data}>
          {busy?'جارٍ الحفظ...':'حفظ التغييرات'}</button>
      </div>
    </form>}
      </div>
    </details>}
  </div>;
}

// The current backend has fixed COMPANY_ADMIN / TEAM_MANAGER / REP roles, not
// v2's dynamic permission-grant tables. Keep the navigation functional without
// suggesting that custom RBAC edits are persisted when that API does not exist.

export {CompanySettingsPage};
