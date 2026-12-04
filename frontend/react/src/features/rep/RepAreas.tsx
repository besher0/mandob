import {useEffect,useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import {inArea} from '../../tourFlow.mjs';
import type {Any} from '../../lib/legacyTypes';
import {typeLabels} from '../../lib/appHelpers';
import {useData,useCompleteMedicalDirectory} from '../../lib/dataHooks';

function RepAreas({refresh,user,onBeginAreaTour,navigate}:Any){
  const {data:areas,error:areaError}=useData('/areas',refresh);
  const {data:coverage,error:coverageError}=useData('/analytics/area-coverage',refresh);
  const {data:workspace,error:workspaceError}=useData('/rep-workspace-summary',refresh);
  const [selected,setSelected]=useState<string|null>(null);
  const [search,setSearch]=useState('');
  const [entityType,setEntityType]=useState('DOCTOR');
  const [page,setPage]=useState(0);
  useEffect(()=>setPage(0),[selected,entityType]);
  const pageSize=100;
  const path=!selected?null:entityType==='DOCTOR'?
    '/reps/'+encodeURIComponent(user.id)+'/doctors':
    '/'+(entityType==='PHARMACY'?'pharmacies':'hospitals')+
      '?areaId='+encodeURIComponent(selected);
  const {data:entities,error:entityError}=useCompleteMedicalDirectory(path,refresh);
  const groupKey=user.teamId?'team:'+user.teamId:'rep:'+user.id;
  const availableAreas=(areas||[]).filter((area:Any)=>
    String(area.name||'').toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const coverageFor=(id:string)=>(coverage?.areas||[]).find((row:Any)=>
    row.areaId===id&&row.groupKey===groupKey);
  const current=(areas||[]).find((area:Any)=>area.id===selected);
  const currentMetrics=current?coverageFor(current.id):null;
  const allVisibleEntities=(entities||[]).filter((item:Any)=>inArea(item,selected||''));
  const visibleEntities=allVisibleEntities.slice(page*pageSize,(page+1)*pageSize);
  const entityKey=entityType==='DOCTOR'?'doctors':
    entityType==='PHARMACY'?'pharmacies':'hospitals';
  const counts=workspace?.visitCounts?.[entityKey]||{};
  const lastDates=workspace?.lastVisitDates?.[entityKey]||{};
  const visitTargets=workspace?.visitTargets?.[entityKey]||{};
  const needsVisit=(item:Any)=>entityType==='HOSPITAL'?
    Number(counts[item.id]||0)<Number(item.target||1):!Number(counts[item.id]||0);
  const entityTitle=entityType==='DOCTOR'?'الأطباء':
    entityType==='PHARMACY'?'الصيدليات':'المشافي';
  const unvisitedLabel=entityType==='HOSPITAL'?'بحاجة زيارة':
    entityType==='PHARMACY'?'غير مزارة':'غير مزار';
  const gradeA=allVisibleEntities.filter((item:Any)=>item.grade==='A').length;
  const privateHospitals=allVisibleEntities.filter((item:Any)=>item.category==='خاص').length;
  const unvisited=workspace?allVisibleEntities.filter(needsVisit).length:null;
  return <div className="rep-medical-page rep-legacy-areas-page">
    <div className="rep-legacy-page-head">
      <h2>{current?'المنطقة: '+current.name:'المناطق'}</h2>
      <button type="button" className="rep-legacy-back"
        onClick={()=>current?setSelected(null):navigate('dashboard')}>
        ← {current?'العودة للمناطق':'الرجوع للرئيسية'}
      </button>
    </div>
    {!current&&<div className="rep-legacy-search-bar">
      <input aria-label="بحث عن منطقة" value={search}
        placeholder="ابحث عن منطقة"
        onChange={e=>setSearch(e.target.value)}/>
    </div>}
    {(areaError||coverageError||workspaceError)&&<Notice kind="error">
      {[areaError,coverageError,workspaceError].filter(Boolean).join('، ')}
    </Notice>}
    {!areas&&!areaError?<Empty text="جارٍ تحميل المناطق..."/>:
      !current&&(!areas?.length?<Empty text="ما في مناطق مسندة لحسابك"/>:
        !availableAreas.length?<Empty text="ما في مناطق تطابق البحث"/>:
        <div className="rep-area-grid">{availableAreas.map((area:Any)=>{
          const metrics=coverageFor(area.id);
          return <button type="button" className="rep-area-card"
            key={area.id} onClick={()=>{setSelected(area.id);setEntityType('DOCTOR');}}>
            <div className="rep-area-preview-head">
              <strong>📍 {area.name}</strong><strong>{metrics?metrics.coverage+'%':'—'}</strong>
            </div>
            <div className="meter"><span style={{width:(metrics?.coverage||0)+'%'}}/></div>
            <small>{metrics?metrics.doctors+' طبيب • '+metrics.unvisited+
              ' غير مزار • '+metrics.gradeA+' أطباء A':'لا توجد بيانات تغطية للمنطقة'}</small>
          </button>;
        })}</div>)}
    {current&&<>
      <div className="rep-hero rep-legacy-area-detail-hero">
        <p>تغطية المنطقة</p>
        <h2>{currentMetrics?currentMetrics.coverage+'%':'—'}</h2>
        <div className="meter"><span style={{width:(currentMetrics?.coverage||0)+'%'}}/></div>
        <small>{currentMetrics?currentMetrics.done+' / '+currentMetrics.target+
          ' زيارة للفريق':'لا توجد أهداف مسجلة لهذه المنطقة'}</small>
      </div>
      <div className="rep-area-tabs" role="group" aria-label="الجهات الطبية في المنطقة">
        {Object.entries(typeLabels).map(([value,label])=>
          <button key={value} type="button" className={'btn small'+
            (entityType===value?' primary':'')} aria-pressed={entityType===value}
            onClick={()=>setEntityType(value)}>{label}</button>)}
      </div>
      <div className="rep-medical-stats rep-legacy-stats-row">
        <div><strong>{entities?allVisibleEntities.length:'—'}</strong><small>{entityTitle}</small></div>
        <div><strong>{unvisited??'—'}</strong><small>{unvisitedLabel}</small></div>
        <div><strong>{entities?(entityType==='HOSPITAL'?privateHospitals:gradeA):'—'}</strong>
          <small>{entityType==='HOSPITAL'?'مشفى خاص':'فئة A'}</small></div>
      </div>
      {entityError&&<Notice kind="error">{entityError}</Notice>}
      {!entities&&!entityError?<Empty text="جارٍ تحميل الجهات..."/>:
        !visibleEntities.length?<Empty text="لا توجد جهات من هذا النوع ضمن المنطقة"/>:
        <div className="rep-medical-list">{visibleEntities.map((item:Any)=>{
          const done=Number(counts[item.id]||0);
          const target=Number(visitTargets[item.id]??item.target??0);
          return <div className="rep-medical-card" key={item.id}>
            <div className="rep-medical-card-head">
              <span className="rep-medical-mini-icon" aria-hidden="true">
                {entityType==='DOCTOR'?'👨‍⚕️':entityType==='PHARMACY'?'💊':'🏥'}
              </span>
              <span><strong>{item.name}</strong>
                <small>{item.specialty||item.kind||item.category||'—'} • {current?.name}</small></span>
              {item.grade&&<span className={'rep-grade rep-grade-'+item.grade}>{item.grade}</span>}
            </div>
            {workspace&&<div className="rep-legacy-cycle-visits">
              <div className="rep-legacy-visit-status">
                <span className={needsVisit(item)?'pending':'visited'}>
                  {needsVisit(item)?unvisitedLabel:'تمت الزيارة'}</span>
              </div>
              <div className="rep-legacy-cycle-last"><small>آخر زيارة بالسايكل:</small>
                <strong>{lastDates[item.id]||'ما تم الزيارة'}</strong>
              </div>
              <div className="rep-legacy-cycle-count"><small>زيارات السايكل:</small>
                <strong>{done} من {target}</strong>
              </div>
              {target>0&&<div className="rep-legacy-cycle-progress"
                role="progressbar" aria-label="نسبة زيارات السايكل"
                aria-valuemin={0} aria-valuemax={target}
                aria-valuenow={Math.min(done,target)}>
                <span style={{width:Math.min(100,Math.round(done/target*100))+'%'}}/>
              </div>}
            </div>}
          </div>;
        })}</div>}
      <div className="rep-medical-pagination">
        <button type="button" className="btn small outline"
          disabled={page===0} onClick={()=>setPage(x=>Math.max(0,x-1))}>السابقة</button>
        <span>الصفحة {page+1} من {Math.max(1,Math.ceil(allVisibleEntities.length/pageSize))}</span>
        <button type="button" className="btn small outline"
          disabled={!entities||(page+1)*pageSize>=allVisibleEntities.length}
          onClick={()=>setPage(x=>x+1)}>التالية</button>
      </div>
      <button type="button" className="btn primary rep-area-round-action"
        onClick={()=>onBeginAreaTour(current.id,entityType)}>
        + جولة {entityTitle} من المنطقة
      </button>
    </>}
  </div>;
}

export {RepAreas};
