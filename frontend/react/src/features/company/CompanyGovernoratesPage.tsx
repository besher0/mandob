import {useEffect,useState} from 'react';
import {Notice,Empty,TextInput,SelectInput,Form} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {post,patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {CompanyLegacyHead,companyWeekBounds,companyCity} from './CompanyUi';
import {CompanyModal} from './CompanyModal';

function CompanyGovernoratesPage({refresh,done,governorate,navigate}:Any){
  const [search,setSearch]=useState('');
  const [selected,setSelected]=useState<string|null>(governorate!=='all'?governorate:null);
  const [provinceOpen,setProvinceOpen]=useState(false);
  const [areaOpen,setAreaOpen]=useState(false);
  const [groupOpen,setGroupOpen]=useState(false);
  const [editArea,setEditArea]=useState<Any>(null);
  const [unassignedArea,setUnassignedArea]=useState<Any>(null);
  const {from,to}=companyWeekBounds();
  const {data:provinces,error:provincesError}=useData('/provinces',refresh);
  const {data:areas,error:areasError}=useData('/areas',refresh);
  const {data:groups,error:groupsError}=useData('/area-groups',refresh);
  const {data:users,error:usersError}=useData('/users',refresh);
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const {data:analyticsSummary,error:analyticsError}=useData('/analytics/summary',refresh);
  const coverage=analyticsSummary?.coverage;
  const {data:visits,error:visitError}=useData('/reports/visits?from='+from+'&to='+to,refresh);
  useEffect(()=>{setSelected(governorate==='all'?null:governorate);},[governorate]);
  const reps=(users||[]).filter((row:Any)=>row.role==='REP');
  const managers=(users||[]).filter((row:Any)=>row.role==='TEAM_MANAGER');
  const allProvinces=provinces||[];
  const unassignedAreas=(areas||[]).filter((area:Any)=>
    !allProvinces.some((province:Any)=>
      area.provinceId?province.id===area.provinceId:companyCity(area)===province.name));
  const normalized=search.trim().toLocaleLowerCase('ar');
  const managerTeams=(manager:Any):string[]=>manager.managedTeams?.length?
    manager.managedTeams.map((link:Any)=>link.teamId):
    manager.teamId?[manager.teamId]:[];
  const managersFor=(teamId:string)=>managers.filter((manager:Any)=>
    managerTeams(manager).includes(teamId));
  const belongs=(area:Any,province:Any)=>
    area.provinceId?area.provinceId===province.id:companyCity(area)===province.name;
  const provinceRows=allProvinces.map((province:Any)=>{
    const cityAreas=(areas||[]).filter((area:Any)=>belongs(area,province));
    const ids=new Set<string>(cityAreas.map((area:Any)=>area.id));
    // Coverage here is based exclusively on assigned targets in this province.
    // Never use company-wide teamTotals for a province with multi-province teams.
    const rows=(coverage?.areas||[]).filter((row:Any)=>ids.has(row.areaId));
    const target=rows.reduce((s:number,row:Any)=>s+(Number(row.target)||0),0);
    const achieved=rows.reduce((s:number,row:Any)=>
      s+Math.min(Number(row.done)||0,Number(row.target)||0),0);
    const cityReps=reps.filter((rep:Any)=>(rep.repAreas||[])
      .some((link:Any)=>ids.has(link.areaId||link.area?.id)));
    const teamIds=new Set<string>([
      ...cityReps.map((rep:Any)=>rep.teamId).filter(Boolean),
      ...(teams||[]).filter((team:Any)=>team.provinceId===province.id)
        .map((team:Any)=>team.id)
    ]);
    // Count only visit targets attributed to this province at time of visit,
    // not the entire tour (which can include targets from other provinces).
    const provinceVisitTargets=(visits?.rows||[]).flatMap((visit:Any)=>
      (visit.targetDetails||[]).filter((target:Any)=>ids.has(target.areaIdAtVisit))
        .map((target:Any)=>({repId:visit.repId,teamIdAtVisit:visit.teamIdAtVisit,
          visitId:visit.id,areaId:target.areaIdAtVisit})));
    const repVisitCount=(repId:string)=>provinceVisitTargets.filter((row:Any)=>row.repId===repId).length;
    const managersNames=[...new Set<string>([...teamIds]
      .flatMap(teamId=>managersFor(teamId).map(manager=>manager.name)))];
    const teamMetrics=new Map<string,Any>();
    for(const teamId of teamIds){
      const subset=rows.filter((row:Any)=>row.teamId===teamId);
      const required=subset.reduce((sum:number,row:Any)=>sum+(Number(row.target)||0),0);
      const completed=subset.reduce((sum:number,row:Any)=>sum+
        Math.min(Number(row.done)||0,Number(row.target)||0),0);
      teamMetrics.set(teamId,{required,completed,coverage:required?
        Math.min(100,Math.round(completed/required*100)):null});
    }
    return {id:province.id,city:province.name,province,areas:cityAreas,reps:cityReps,
      teamIds,managersNames,teamMetrics,repVisitCount,visits:provinceVisitTargets.length,
      coverage:target?Math.min(100,Math.round(achieved/target*100)):null,
      attention:rows.filter((row:Any)=>Number(row.target)>0&&Number(row.coverage)<60).length,
      required:target,done:achieved};
  });
  const metrics=provinceRows.filter((item:Any)=>item.city.toLocaleLowerCase('ar').includes(normalized));
  const current=provinceRows.find((item:Any)=>item.city===selected);
  const groupsForProvince=(current?groups||[]:[]).filter((group:Any)=>
    group.provinceId===current?.id||
    (!group.provinceId&&current?.areas.some((area:Any)=>area.groupId===group.id)));
  const errors=[provincesError,areasError,groupsError,usersError,teamsError,
    analyticsError,visitError].filter(Boolean);
  async function saveProvince(fd:FormData){
    const province=await post('/provinces',{name:val(fd,'name')});
    setProvinceOpen(false);setSelected(province.name);done();
  }
  async function saveArea(fd:FormData){
    if(!current)return;
    const body:Any={name:val(fd,'name'),provinceId:current.id,
      groupId:val(fd,'groupId')||null};
    if(editArea){
      await patch('/areas/'+encodeURIComponent(editArea.id),body);
      setEditArea(null);
    }else{
      await post('/areas',body);
      setAreaOpen(false);
    }
    done();
  }
  async function saveGroup(fd:FormData){
    if(!current)return;
    await post('/area-groups',{name:val(fd,'name'),provinceId:current.id});
    setGroupOpen(false);done();
  }
  return <div className="company-governorates-page">
    <CompanyLegacyHead title="المحافظات"
      actions={<button className="primary-button" type="button" onClick={()=>setProvinceOpen(true)}>
        + إضافة محافظة</button>}/>
    {errors.length>0&&<Notice kind="error">{errors[0]}</Notice>}
    {!provinces&&!provincesError&&<Empty text="جارٍ تحميل المحافظات..."/>}
    {!current&&<>
      <div className="governorates-toolbar"><div className="search-box"><span>⌕</span>
        <input type="search" value={search} onChange={e=>setSearch(e.target.value)}
          placeholder="البحث عن محافظة..."/></div>
        <div className="governorates-count"><span>المحافظات</span>
          <strong>{metrics.length}</strong></div></div>
      <div className="governorates-list">{metrics.map((item:Any)=>
        <article className="governorate-list-card" key={item.id}>
          <div className="governorate-list-main"><div className="governorate-icon large">
            {item.city.slice(0,1)}</div>
            <div><h3>{item.city}</h3>
              <span>{item.teamIds.size} فرق • {item.reps.length} مندوب • {item.areas.length} منطقة</span>
              <p className="company-province-manager-names">
                <b>مدراء الفرق:</b> {item.managersNames.join('، ')||'غير معيّنين'}</p>
            </div></div>
          <div className="governorate-list-metric"><span>التغطية</span>
            <strong>{item.coverage===null?'لا تكليف':item.coverage+'%'}</strong></div>
          <div className="governorate-list-metric"><span>زيارات الأسبوع</span>
            <strong>{item.visits}</strong></div>
          <div className="governorate-list-metric"><span>بحاجة للمتابعة</span>
            <strong>{item.attention}</strong></div>
          <div className="governorate-list-progress"><div className="progress-track">
            <div className="progress-value" style={{width:(item.coverage??0)+'%'}}/></div></div>
          <button className="outline-button" type="button" onClick={()=>{
            setSelected(item.city)}}>عرض التفاصيل والمناطق</button>
        </article>)}</div>
        {provinces&&metrics.length===0&&<Empty text="لا توجد محافظات مطابقة"/>}
        {Boolean(unassignedAreas.length)&&<section className="dashboard-card company-province-unassigned">
          <div className="card-heading"><div><h3>مناطق لم تُربط بمحافظة بعد</h3>
            
          </div><span className="badge">{unassignedAreas.length} منطقة</span></div>
          <div className="company-province-area-grid">{unassignedAreas.map((area:Any)=>
            <div className="company-province-area-card" key={area.id}>
              <strong>{area.name}</strong><small>{area.city||'محافظة غير محددة'}</small>
              <button className="outline-button" type="button" onClick={()=>setUnassignedArea(area)}>
                ربط بمحافظة</button>
            </div>)}</div>
        </section>}
    </>}
    {current&&<div className="company-governorate-details">
      <button className="back-button" type="button" onClick={()=>{
        setSelected(null)}}>→ العودة للمحافظات</button>
      <div className="governorate-details-head"><div className="governorate-details-title">
        <div className="governorate-icon details">{current.city.slice(0,1)}</div><div>
          <span>المحافظة</span><h2>{current.city}</h2>
          <p>{current.teamIds.size} فرق • {current.reps.length} مندوب • {current.areas.length} منطقة</p>
          <p className="company-province-manager-names"><b>مدراء الفرق:</b> {
            current.managersNames.join('، ')||'غير معيّنين'}</p>
        </div></div>
        <div className="details-head-actions">
          <button className="outline-button" type="button" onClick={()=>
            document.getElementById('company-province-areas')?.scrollIntoView({
              behavior:'smooth',block:'start'})}>المناطق والمجموعات</button>
          <button className="primary-button" type="button" onClick={()=>setAreaOpen(true)}>
            + إضافة منطقة</button>
        </div></div>
      <div className="stats-grid governorate-stats">
        <article className="stat-card"><div className="stat-head"><span>تغطية المحافظة</span></div>
          <strong>{current.coverage===null?'لا تكليف':current.coverage+'%'}</strong>
          <div className="progress-track"><div className="progress-value"
            style={{width:(current.coverage??0)+'%'}}/></div>
          </article>
        <article className="stat-card"><div className="stat-head"><span>زيارات الأسبوع</span></div>
          <strong>{current.visits}</strong><small>الجهات المسجلة داخل المحافظة فقط</small></article>
        <article className="stat-card"><div className="stat-head"><span>المندوبون</span></div>
          <strong>{current.reps.length}</strong><small>المندوبون المسندة لهم مناطق</small></article>
        <article className="stat-card"><div className="stat-head"><span>بحاجة للمتابعة</span></div>
          <strong>{current.attention}</strong><small>تكليفات مناطق منخفضة التغطية</small></article>
      </div>
      <div className="governorate-details-grid">
        <section className="dashboard-card"><div className="card-heading"><div>
          <h3>الفرق ومدراء الفرق</h3><p>الفرق العاملة في مناطق المحافظة</p></div>
          <button className="text-button" type="button" onClick={()=>navigate('teams')}>عرض الكل</button></div>
          <div className="details-team-list">{[...current.teamIds].map((teamId:string)=>{
            const team=(teams||[]).find((row:Any)=>row.id===teamId);
            const repsInTeam=current.reps.filter((rep:Any)=>rep.teamId===teamId);
            const teamManagers=managersFor(teamId);
            const metrics=current.teamMetrics.get(teamId);
            return <div className="details-team-row" key={teamId}>
              <div className="details-team-main"><div className="team-avatar">
                {team?.name?.slice(0,2)||'T'}</div><div><strong>{team?.name||'فريق'}</strong>
                <span>{repsInTeam.length} مندوب</span></div></div>
              <div className="details-team-manager"><span>مدراء الفريق</span>
                <strong>{teamManagers.map(m=>m.name).join('، ')||'غير معيّن'}</strong></div>
              <div className="details-team-coverage">
                <strong>{metrics?.coverage===null?'لا تكليف':(metrics?.coverage??'—')+'%'}</strong>
                <span>تغطية الفريق بالمحافظة</span></div>
            </div>})}</div>
          {!current.teamIds.size&&<Empty text="لا توجد فرق مسندة لمناطق المحافظة"/>}
        </section>
        <section className="dashboard-card"><div className="card-heading"><div>
          <h3>المناطق</h3><p>التغطية حسب مناطق المحافظة</p></div>
          <button className="text-button" type="button" onClick={()=>
            document.getElementById('company-province-areas')?.scrollIntoView({
              behavior:'smooth'})}>إدارة المناطق</button></div>
          <div className="area-performance-list">{current.areas.map((area:Any)=>{
            const rows=(coverage?.areas||[]).filter((row:Any)=>row.areaId===area.id);
            const target=rows.reduce((s:number,row:Any)=>s+(Number(row.target)||0),0);
            const achieved=rows.reduce((s:number,row:Any)=>s+
              Math.min(Number(row.done)||0,Number(row.target)||0),0);
            const pct=target?Math.min(100,Math.round(achieved/target*100)):null;
            return <div className="area-performance-item" key={area.id}>
              <div className="area-performance-head"><strong>{area.name}</strong>
                <span>{pct===null?'لا تكليف':pct+'%'}</span></div>
              <div className="progress-track"><div className="progress-value"
                style={{width:(pct??0)+'%'}}/></div></div>})}</div>
          {!current.areas.length&&<Empty text="لا توجد مناطق ضمن المحافظة"/>}
        </section>
      </div>
      <section id="company-province-areas" className="dashboard-card company-province-area-section">
        <div className="card-heading"><div><h3>مناطق محافظة {current.city}</h3>
          </div>
          <div className="details-head-actions">
            <button type="button" className="outline-button" onClick={()=>setGroupOpen(true)}>
              + مجموعة مناطق</button>
            <button type="button" className="primary-button" onClick={()=>setAreaOpen(true)}>
              + منطقة</button>
          </div></div>
        <div className="company-province-groups">
          {[...groupsForProvince.map((group:Any)=>({
            id:group.id,name:group.name,items:current.areas.filter((area:Any)=>area.groupId===group.id)
          })),{id:'none',name:'غير مصنفة',items:current.areas.filter((area:Any)=>!area.groupId)}]
            .filter(group=>group.items.length>0||group.id!=='none').map(group=>
            <section className="company-province-group" key={group.id}>
              <h4>{group.name} <small>{group.items.length} منطقة</small></h4>
              <div className="company-province-area-grid">{group.items.map((area:Any)=>
                <article className="company-province-area-card" key={area.id}>
                  <strong>{area.name}</strong><small>{group.name}</small>
                  <button className="outline-button" type="button"
                    onClick={()=>setEditArea(area)}>تعديل المنطقة</button>
                </article>)}</div>
            </section>)}
        </div>
        {!current.areas.length&&<Empty text="أضف أول منطقة داخل المحافظة"/>}
        
      </section>
      <section className="dashboard-card reps-section"><div className="card-heading"><div>
        <h3>المندوبون</h3><p>زيارات مندوبي المحافظة الفعلية خلال هذا الأسبوع</p></div>
        <button className="text-button" type="button" onClick={()=>navigate('teams')}>
          عرض جميع المندوبين</button></div>
        <div className="simple-table company-rep-performance-table">
          <div className="simple-table-head"><span>المندوب</span><span>الفريق</span>
            <span>زيارات المحافظة</span><span>الحالة</span></div>
          <div className="simple-table-body">{current.reps.map((rep:Any)=>
            <div className="simple-table-row" key={rep.id}>
              <span className="rep-table-user"><i className="rep-table-avatar">
                {rep.name.slice(0,1)}</i><span><b>{rep.name}</b>
                <small>{rep.username}</small></span></span>
              <span>{rep.team?.name||'—'}</span>
              <strong>{current.repVisitCount(rep.id)}</strong>
              <span className={'rep-status '+(rep.active?'success':'neutral')}>
                {rep.active?'نشط':'موقوف'}</span>
            </div>)}</div></div>
      </section>
    </div>}
    <CompanyModal open={Boolean(unassignedArea)} title="ربط المنطقة بمحافظة"
      subtitle={unassignedArea?.name||''} onClose={()=>setUnassignedArea(null)}>
      <Form key={unassignedArea?.id} onSave={async(fd:FormData)=>{
        if(!unassignedArea)return;
        await patch('/areas/'+encodeURIComponent(unassignedArea.id),{
          provinceId:val(fd,'provinceId')});
        setUnassignedArea(null);done();
      }}>
        <SelectInput name="provinceId" label="المحافظة" options={allProvinces.map((p:Any)=>({
          value:p.id,label:p.name}))}/>
      </Form>
    </CompanyModal>
    <CompanyModal open={provinceOpen} title="إضافة محافظة" onClose={()=>setProvinceOpen(false)}>
      <Form onSave={saveProvince}><TextInput name="name" label="اسم المحافظة"/></Form>
    </CompanyModal>
    <CompanyModal open={areaOpen||Boolean(editArea)} title={editArea?'تعديل المنطقة':'إضافة منطقة'}
      subtitle={current?'المحافظة: '+current.city:''}
      onClose={()=>{setAreaOpen(false);setEditArea(null)}}>
      <Form key={editArea?.id||'new'} onSave={saveArea}>
        <TextInput name="name" label="اسم المنطقة" defaultValue={editArea?.name||''}/>
        <label className="field">المحافظة
          <input type="text" readOnly value={current?.city||''}/></label>
        <SelectInput name="groupId" label="مجموعة المناطق" required={false}
          defaultValue={editArea?.groupId||''} placeholder="غير مصنفة"
          options={(groups||[]).filter((group:Any)=>
            !group.provinceId||group.provinceId===current?.id).map((group:Any)=>({
              value:group.id,label:group.name}))}/>
      </Form>
    </CompanyModal>
    <CompanyModal open={groupOpen} title="إضافة مجموعة مناطق"
      subtitle={current?'المجموعة مخصصة لمحافظة '+current.city:''}
      onClose={()=>setGroupOpen(false)}>
      <Form onSave={saveGroup}><TextInput name="name" label="اسم المجموعة"/></Form>
    </CompanyModal>
  </div>;
}

export {CompanyGovernoratesPage};
