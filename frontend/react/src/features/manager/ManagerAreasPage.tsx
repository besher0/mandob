import {useState} from 'react';
import {Notice,Empty,TextInput,SelectInput,Form} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {post,patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {ManagerLegacyHead} from './ManagerUi';
import {useCloseOnEscape} from '../../hooks/useCloseOnEscape';
import {Frequency} from '../analytics/Frequency';

function LegacyManagerAreasPage({refresh,user,done}:Any){
  const {data:areas,error}=useData('/areas',refresh);
  const {data:groups}=useData('/area-groups',refresh);
  const {data:coverage}=useData('/analytics/area-coverage',refresh);
  const {data:users}=useData('/users',refresh);
  const [selected,setSelected]=useState<string|null>(null);
  const [createMode,setCreateMode]=useState<'area'|'group'|null>(null);
  const [editArea,setEditArea]=useState<string|null>(null);
  const [areaSearch,setAreaSearch]=useState(''),[groupFilter,setGroupFilter]=useState('');
  useCloseOnEscape(Boolean(createMode||editArea),()=>{
    if(editArea)setEditArea(null);else setCreateMode(null);
  });
  const {data:details,error:detailsError}=useData(
    selected?'/areas/'+encodeURIComponent(selected)+'/details':null,refresh);
  const {data:performance,error:performanceError}=useData(
    selected?'/manager/areas/'+encodeURIComponent(selected)+'/performance':null,refresh);
  const coverageRows=(coverage?.areas||[]).filter((row:Any)=>
    !user.teamId||row.groupKey==='team:'+user.teamId);
  const coverageFor=(id:string)=>coverageRows.find((row:Any)=>row.areaId===id);
  const reps=(users||[]).filter((row:Any)=>row.role==='REP');
  const areaReps=(id:string)=>reps.filter((rep:Any)=>
    (rep.repAreas||[]).some((link:Any)=>link.areaId===id));
  const total=areas?.length||0;
  const avg=total?Math.round((areas||[]).reduce((sum:number,area:Any)=>
    sum+(coverageFor(area.id)?.coverage||0),0)/total):0;
  const low=(areas||[]).filter((area:Any)=>(coverageFor(area.id)?.coverage||0)<60).length;
  const groupId=(area:Any)=>area.groupId||area.group?.id||null;
  const filteredAreas=(areas||[]).filter((area:Any)=>
    (!groupFilter||String(groupId(area)||'none')===groupFilter)&&
    [area.name,area.city,area.group?.name].join(' ').toLocaleLowerCase('ar')
      .includes(areaSearch.trim().toLocaleLowerCase('ar')));
  const editing=(areas||[]).find((area:Any)=>area.id===editArea);
  const renderCard=(area:Any)=>{
    const row=coverageFor(area.id),value=row?.coverage??0;
    return <div className="card entity manager-area-card" key={area.id}>
      <div className="entity-top"><div><h4>📍 {area.name}</h4>
        <p>{area.group?.name||'غير مصنفة'}</p></div>
        <span className="badge">{areaReps(area.id).length} مندوب</span></div>
      <div className="entity-meta"><div className="meta"><span>التغطية</span><b>{value}%</b></div>
        <div className="meta"><span>غير مزار</span><b>{row?.unvisited??0}</b></div></div>
      <div className="progress manager-area-progress"><i style={{width:value+'%'}}/></div>
      <div className="manager-card-actions">
        <button className="btn" type="button" onClick={()=>setSelected(area.id)}>عرض التفاصيل</button>
        <button className="btn secondary" type="button"
          onClick={()=>setEditArea(area.id)}>تعديل سريع</button>
      </div>
    </div>;
  };
  if(selected){
    return <div className="manager-legacy-page manager-area-full-page">
      <ManagerLegacyHead title={details?.area?.name||'تفاصيل المنطقة'}
        subtitle={details?.area?.group?.name||'منطقة ضمن نطاق الفريق'}
        actions={<button className="btn secondary" type="button"
          onClick={()=>setSelected(null)}>← العودة للمناطق</button>}/>
      {(detailsError||performanceError)&&<Notice kind="error">
        {detailsError||performanceError}</Notice>}
      <div className="stats-row manager-area-detail-stats">
        {[['المندوبون',details?.totals?.reps],['الأطباء',details?.totals?.doctors],
          ['الصيدليات',details?.totals?.pharmacies],['المشافي',details?.totals?.hospitals]]
          .map(([label,value])=><div className="card small-stat" key={String(label)}>
            <span>{label}</span><strong>{value??'—'}</strong></div>)}
      </div>
      <div className="card section manager-area-cycle-card">
        <div><span>السايكل الحالي</span><strong>{
          performance?.cycle?.start||'—'} — {performance?.cycle?.end||'—'}</strong></div>
        <div><span>Frequency</span><strong>A: {performance?.cycle?.frequency?.A??'—'} • B: {
          performance?.cycle?.frequency?.B??'—'} • C: {
          performance?.cycle?.frequency?.C??'—'}</strong></div>
      </div>
      <div className="rep-section-heading">
        <h2>المندوبون المسؤولون</h2>
        <span className="muted">أداء كل مندوب في هذه المنطقة وفق مواقع الزيارات المسجلة</span>
      </div>
      {!performance&&!performanceError?<Empty text="جارٍ احتساب أداء المنطقة..."/>:
        performance?.reps?.length?<div className="entity-grid manager-area-per-rep">
          {performance.reps.map((rep:Any)=><div className="card entity" key={rep.id}>
            <div className="entity-top"><div><h4>{rep.name}</h4>
              <p>{rep.teamName}</p></div><span className="badge">{rep.coverage}%</span></div>
            <div className="entity-meta">
              <div className="meta"><span>الأطباء المزورون</span>
                <b>{rep.visitedDoctors} من {rep.doctorsCount}</b></div>
              <div className="meta"><span>الزيارات</span>
                <b>{rep.completedVisits} من {rep.requiredVisits}</b></div>
            </div>
            <div className="progress"><i style={{width:rep.coverage+'%'}}/></div>
          </div>)}</div>:<Empty text="لا يوجد مندوبون مستلمون لهذه المنطقة"/>}
      <div className="manager-area-entities-grid">
        {[['الأطباء',details?.doctors],['الصيدليات',details?.pharmacies],
          ['المشافي',details?.hospitals]].map(([label,items])=>
          <div className="card section" key={String(label)}>
            <h3>{label}</h3>
            <div className="manager-detail-list">{(items as Any[]||[]).slice(0,40)
              .map((item:Any)=><div key={item.id}><b>{item.name}</b>
                <small>{item.specialty||item.category||item.grade||'—'}</small></div>)}
              {!items&&<Empty text="جارٍ تحميل الجهات..."/>}
            </div>
          </div>)}
      </div>
    </div>;
  }
  return <div className="manager-legacy-page">
    <ManagerLegacyHead title="المناطق" subtitle="إدارة مناطق الفريق وتوزيع المندوبين"
      actions={<div className="manager-card-actions">
        <button className="btn secondary" type="button"
          onClick={()=>setCreateMode('group')}>+ مجموعة جديدة</button>
        <button className="btn" type="button" onClick={()=>setCreateMode('area')}>
          + منطقة جديدة</button>
      </div>}/>
    {error&&<Notice kind="error">{error}</Notice>}
    <div className="toolbar manager-toolbar manager-area-toolbar" role="search">
      <input className="search" aria-label="بحث في المناطق" placeholder="ابحث باسم المنطقة أو المحافظة…"
        value={areaSearch} onChange={e=>setAreaSearch(e.target.value)}/>
      <select className="select" aria-label="تصفية مجموعة المناطق" value={groupFilter}
        onChange={e=>setGroupFilter(e.target.value)}>
        <option value="">كل المجموعات</option>
        {(groups||[]).map((group:Any)=><option key={group.id} value={group.id}>{group.name}</option>)}
        <option value="none">غير مصنفة</option>
      </select>
      {(areaSearch||groupFilter)&&<button className="btn secondary" type="button"
        onClick={()=>{setAreaSearch('');setGroupFilter('')}}>مسح الفلاتر</button>}
      <span className="muted" role="status">{filteredAreas.length} من {total} منطقة</span>
    </div>
    <div className="stats-row manager-area-stats">
      <div className="card small-stat"><span>إجمالي المناطق</span><strong>{total}</strong></div>
      <div className="card small-stat"><span>متوسط التغطية</span><strong>{avg}%</strong></div>
      <div className="card small-stat"><span>مناطق منخفضة</span><strong>{low}</strong></div>
    </div>
    {!areas&&!error?<Empty text="جارٍ تحميل المناطق..."/>:
      <>
        {(groups||[]).map((group:Any)=>{
          const list=filteredAreas.filter((area:Any)=>groupId(area)===group.id);
          if(!list.length)return null;
          return <section className="manager-area-group" key={group.id}>
            <div className="manager-area-group-head"><div><h3>{group.name}</h3>
              <p>{list.length} منطقة</p></div></div>
            <div className="entity-grid">{list.map(renderCard)}</div>
          </section>;
        })}
        {filteredAreas.some((area:Any)=>!groupId(area))&&<section className="manager-area-group">
          <div className="manager-area-group-head"><div><h3>غير مصنفة</h3>
            <p>{filteredAreas.filter((area:Any)=>!groupId(area)).length} منطقة</p></div></div>
          <div className="entity-grid">{filteredAreas.filter((area:Any)=>!groupId(area)).map(renderCard)}</div>
        </section>}
        {areas&&filteredAreas.length===0&&<Empty text="لا توجد مناطق مطابقة للفلاتر الحالية"/>}
      </>}
    {createMode&&<div className="modal-backdrop show manager-inline-modal">
      <div className="modal" role="dialog" aria-modal="true" aria-label="إضافة منطقة أو مجموعة"><div className="modal-head"><h3>{
        createMode==='group'?'إضافة مجموعة مناطق جديدة':'إضافة منطقة جديدة'}</h3>
        <button className="close-btn" type="button" onClick={()=>setCreateMode(null)}>✕</button></div>
        <p className="muted">يجب إسناد المنطقة إلى مندوب من فريقك.
          {createMode==='group'?' أنشئ أول منطقة مع المجموعة حتى تظهر مباشرة ضمن مناطق فريقك.':''}</p>
        <Form onSave={async(fd:FormData)=>{
          await post('/manager/areas',{
            name:val(fd,'name'),city:val(fd,'city')||null,
            ...(createMode==='group'?{newGroupName:val(fd,'newGroupName')}:
              {groupId:val(fd,'groupId')||null}),
            repIds:fd.getAll('repId').map(String)});
          setCreateMode(null);done();
        }}>
          {createMode==='group'&&<TextInput name="newGroupName" label="اسم المجموعة الجديدة"/>}
          <TextInput name="name" label="اسم المنطقة"/>
          <TextInput name="city" label="المحافظة" required={false}/>
          {createMode==='area'&&<SelectInput name="groupId" label="المجموعة"
            required={false} placeholder="غير مصنفة" options={(groups||[]).map((g:Any)=>({
              value:g.id,label:g.name}))}/>}
          <strong>المندوبون الذين ستُسند لهم المنطقة</strong>
          <div className="manager-check-grid">{reps.map((rep:Any)=>
            <label className="manager-check-row" key={rep.id}>
              <input type="checkbox" name="repId" value={rep.id}/>{rep.name}
            </label>)}</div>
        </Form>
      </div>
    </div>}
    {editing&&<div className="modal-backdrop show manager-inline-modal">
      <div className="modal" role="dialog" aria-modal="true" aria-label="تعديل منطقة"><div className="modal-head"><h3>تعديل منطقة {editing.name}</h3>
        <button className="close-btn" type="button" onClick={()=>setEditArea(null)}>✕</button></div>
        
        <Form key={editing.id} onSave={async(fd:FormData)=>{
          await patch('/manager/areas/'+encodeURIComponent(editing.id),{
            name:val(fd,'name'),city:val(fd,'city')||null,
            groupId:val(fd,'groupId')||null});
          setEditArea(null);done();
        }}>
          <TextInput name="name" label="اسم المنطقة" defaultValue={editing.name}/>
          <TextInput name="city" label="المحافظة" required={false}
            defaultValue={editing.city||''}/>
          <SelectInput name="groupId" label="المجموعة" required={false}
            defaultValue={editing.groupId||''} placeholder="غير مصنفة"
            options={(groups||[]).map((g:Any)=>({value:g.id,label:g.name}))}/>
        </Form>
      </div>
    </div>}
  </div>;
}

export {LegacyManagerAreasPage};
