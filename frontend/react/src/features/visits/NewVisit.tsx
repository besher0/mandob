import React,{useEffect,useState,useRef} from 'react';
import {Section,Notice,Empty} from '../../components/FormPrimitives';
import {targetsForAreas,retainSelectedTargets,matchingTourAreas,resolvedTourArea,filterTourTargets} from '../../tourFlow.mjs';
import {GPS_WAIT_MS,watchAccurateLocation} from '../../locationFix.mjs';
import type {Any} from '../../lib/legacyTypes';
import {typeLabels} from '../../lib/appHelpers';
import {api,post} from '../../lib/appData';
import {today} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {useCloseOnEscape} from '../../hooks/useCloseOnEscape';
import {isGpsError,saveStoredTourFilters,loadStoredTourFilters} from './tourFilters';

function NewVisit({refresh,done,user,onSaved,initialAreaId=null,initialType=null}:Any){
  type TourStep='setup'|'targets'|'review';
  const maxTargets=100;
  const [step,setStep]=useState<TourStep>(initialAreaId?'targets':'setup');
  const [type,setType]=useState(initialType||'DOCTOR');
  const [storedFilters]=useState(()=>loadStoredTourFilters(user.id,initialType||'DOCTOR'));
  const [selectedAreaIds,setSelectedAreaIds]=useState<string[]>(
    initialAreaId?[initialAreaId]:[]);
  const [targetIds,setTargetIds]=useState<string[]>([]);
  const [areaByTarget,setAreaByTarget]=useState<Record<string,string>>({});
  // Product promotion is recorded once for the whole tour. Presence means
  // the product was promoted; the value is the total quantity distributed.
  const [visitProducts,setVisitProducts]=useState<Record<string,number>>({});
  const [visitNote,setVisitNote]=useState('');
  const [visitDate,setVisitDate]=useState(today());
  const [search,setSearch]=useState('');
  const [filterGrades,setFilterGrades]=useState<string[]>(storedFilters.grades);
  const [filterSpecialties,setFilterSpecialties]=useState<string[]>(storedFilters.specialties);
  const [filterCategories,setFilterCategories]=useState<string[]>(storedFilters.categories);
  const [unvisitedOnly,setUnvisitedOnly]=useState(storedFilters.unvisitedOnly);
  const [filterOpen,setFilterOpen]=useState(false);
  useCloseOnEscape(filterOpen,()=>setFilterOpen(false));
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[last,setLast]=useState('');
  const [loadRetry,setLoadRetry]=useState(0);
  const activeGps=useRef<{cancel:()=>void}|null>(null);
  const mounted=useRef(true);
  const retryDraft=useRef<{signature:string,body:Any}|null>(null);
  useEffect(()=>{
    saveStoredTourFilters(user.id,type,{grades:filterGrades,specialties:filterSpecialties,
      categories:filterCategories,unvisitedOnly});
  },[user.id,type,filterGrades,filterSpecialties,filterCategories,unvisitedOnly]);
  useEffect(()=>{
    mounted.current=true;
    return ()=>{
      mounted.current=false;
      activeGps.current?.cancel();
      activeGps.current=null;
    };
  },[]);
  const route=type==='DOCTOR'?'/reps/'+user.id+'/doctors':
    type==='PHARMACY'?'/pharmacies':'/hospitals';
  const {data:targets,error:loadError}=useData(route,refresh+':'+loadRetry);
  const {data:areas,error:areaError}=useData('/areas',refresh+':'+loadRetry);
  const {data:workspace,error:workspaceError}=useData(
    '/rep-workspace-summary',refresh+':'+loadRetry);
  const {data:overview,error:overviewError}=useData(
    '/analytics/rep-overview',refresh+':'+loadRetry);
  const areaGroupKey=user.teamId?'team:'+user.teamId:'rep:'+user.id;
  const areaCoverageRows=overview?.coverage?.areas||[];
  const areaStats=(areaId:string)=>areaCoverageRows.find((row:Any)=>
    row.groupKey===areaGroupKey&&row.areaId===areaId);
  const {data:plan,error:planError}=useData('/rep-plan',refresh+':'+loadRetry);
  const {data:specialtyOptions}=useData('/specialties',refresh+':'+loadRetry);
  const products=plan?.products||[];
 
  const chosenAreas=(areas||[]).filter((area:Any)=>selectedAreaIds.includes(area.id));
  const allowedTargets=targetsForAreas(targets||[],selectedAreaIds);
  const cycleKey=type==='DOCTOR'?'doctors':type==='PHARMACY'?'pharmacies':'hospitals';
  const cycleVisits=workspace?.visitCounts?.[cycleKey]||null;
  const cycleTargets=workspace?.visitTargets?.[cycleKey]||null;
  const cycleLastVisits=workspace?.lastVisitDates?.[cycleKey]||{};
  const filteredTargets=filterTourTargets(allowedTargets,{
    type,search,grades:filterGrades,specialties:filterSpecialties,
    categories:filterCategories,unvisitedOnly,
    visitCounts:cycleVisits,visitTargets:cycleTargets
  });
  const specialties=[...new Set<string>([
    ...(specialtyOptions||[]),
    ...allowedTargets.map((item:Any)=>String(item.specialty||'').trim())
  ].filter((value:string)=>Boolean(value)))].sort((a,b)=>a.localeCompare(b,'ar'));
  const offeredCategories=type==='PHARMACY'?
    ['مستقلة','نقابية','مستوصف','مشفى','حكومية']:
    ['حكومي','خاص','تخصصي','مركز طبي'];
  const categories=[...new Set<string>([...offeredCategories,
    ...allowedTargets.map((item:Any)=>{
      const value=type==='PHARMACY'?item.kind:item.category;
      return typeof value==='string'?value.trim():'';
    })])].filter(Boolean);
  const activeFilters=[
    ...filterGrades.map(value=>({kind:'grade',value,label:'تصنيف '+value})),
    ...filterSpecialties.map(value=>({kind:'specialty',value,label:value})),
    ...filterCategories.map(value=>({kind:'category',value,label:value})),
    ...(unvisitedOnly?[{kind:'status',value:'unvisited',
      label:type==='HOSPITAL'?'بحاجة زيارة':type==='PHARMACY'?'غير مزارة':'غير مزار'}]:[])
  ];
  const selectedTargets=allowedTargets.filter((item:Any)=>targetIds.includes(item.id));
  const matchingAreaIds=(item:Any)=>matchingTourAreas(item,selectedAreaIds);
  const resolvedArea=(item:Any)=>resolvedTourArea(item,selectedAreaIds,areaByTarget[item.id]);
  const selectionValid=targetIds.length>0&&targetIds.length<=maxTargets&&
    targetIds.length===selectedTargets.length&&
    selectedTargets.every((item:Any)=>Boolean(resolvedArea(item)));

  function resetFilters(){
    setFilterGrades([]);setFilterSpecialties([]);setFilterCategories([]);
    setUnvisitedOnly(false);setSearch('');
  }
  function toggleFilter(value:string,active:string[],setter:Any){
    setter((current:string[])=>current.includes(value)?
      current.filter(item=>item!==value):[...current,value]);
  }
  function removeFilter(kind:string,value:string){
    if(kind==='grade')setFilterGrades(current=>current.filter(item=>item!==value));
    if(kind==='specialty')setFilterSpecialties(current=>current.filter(item=>item!==value));
    if(kind==='category')setFilterCategories(current=>current.filter(item=>item!==value));
    if(kind==='status')setUnvisitedOnly(false);
  }

  function chooseType(next:string){
    if(next!==type){
      setType(next);setSelectedAreaIds([]);setTargetIds([]);setAreaByTarget({});
      setVisitProducts({});setVisitNote('');
      const stored=loadStoredTourFilters(user.id,next);
      setFilterGrades(stored.grades);setFilterSpecialties(stored.specialties);
      setFilterCategories(stored.categories);setUnvisitedOnly(stored.unvisitedOnly);
      setSearch('');setFilterOpen(false);retryDraft.current=null;
    }
    setError('');setLast('');setStep('setup');
  }
  function proceedToTargets(){
    if(!areas||areaError||!targets||loadError){
      setError('لازم تكتمل بيانات المناطق والجهات قبل المتابعة');return;
    }
    if(!selectedAreaIds.length){setError('اختر منطقة واحدة على الأقل');return;}
    setTargetIds(previous=>retainSelectedTargets(previous,allowedTargets));
    setAreaByTarget(previous=>{
      const next:Record<string,string>={};
      for(const item of allowedTargets){
        const areaId=resolvedTourArea(item,selectedAreaIds,previous[item.id]);
        if(areaId)next[item.id]=areaId;
      }
      return next;
    });
    setSearch('');setError('');setStep('targets');
  }
  function proceedToReview(){
    if(!selectionValid||loadError||areaError){
      setError('اختر جهة واحدة على الأقل، وإذا كانت الجهة مشتركة بين مناطق مختارة حدّد منطقة زيارتها');return;
    }
    setError('');setStep('review');
  }
  async function save(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy)return;
    setBusy(true);setError('');setLast('');
    try{
      if(!selectionValid||!chosenAreas.length||loadError||areaError)
        throw Error('اختيار الجهات أو منطقة زيارتها غير مكتمل');
      if(!visitDate||visitDate>today())throw Error('تاريخ الجولة غير صحيح أو في المستقبل');
      const orderedAreas=[...targetIds].sort().map(id=>{
        const item=selectedTargets.find((row:Any)=>row.id===id);
        return [id,item?resolvedArea(item):null];
      });
      if(orderedAreas.some(([,areaId])=>!areaId))
        throw Error('في جهة مشتركة بين عدة مناطق ولم يتم اختيار منطقة زيارتها');
      const orderedProducts=Object.entries(visitProducts)
        .sort(([a],[b])=>a.localeCompare(b))
        .map(([productId,quantity])=>({productId,quantity}));
      const note=visitNote.trim();
      const signature=JSON.stringify([type,visitDate,orderedAreas,orderedProducts,note]);
      let body:Any;
      if(retryDraft.current?.signature===signature)body=retryDraft.current.body;
      else{
        // Fetch the active server policy for every new round (not a Vite build-time constant).
        const policy=await api('/visit-location-policy');
        const maxAccuracyMeters=policy?.maxAccuracyMeters;
        if(typeof maxAccuracyMeters!=='number'||!Number.isFinite(maxAccuracyMeters)||maxAccuracyMeters<=0)
          throw Error('تعذّر قراءة إعدادات دقة الموقع من الخادم');
        if(!mounted.current)return;
        const gps=watchAccurateLocation(navigator.geolocation,{
          requiredAccuracy:maxAccuracyMeters,
          waitMs:GPS_WAIT_MS
        });
        activeGps.current=gps;
        let position:GeolocationPosition;
        try{position=await gps.promise;}
        finally{if(activeGps.current===gps)activeGps.current=null;}
        // Navigating away cancels the watch and must not submit a detached round.
        if(!mounted.current)return;
        body={clientVisitId:crypto.randomUUID(),type,visitDate,targetIds:[...targetIds],
          areaByTarget:Object.fromEntries(orderedAreas),products:orderedProducts,note,
          location:{latitude:position.coords.latitude,longitude:position.coords.longitude,
            accuracy:position.coords.accuracy,capturedAt:new Date(position.timestamp).toISOString()}};
        retryDraft.current={signature,body};
      }
      // Reuse the exact request after network errors to retain visit idempotency.
      const result=await post('/visits',body);
      setLast('تم حفظ الجولة رقم '+result.id+
        (result.duplicate?' (كانت محفوظة مسبقاً)':'')+' مع موقع نهاية الجولة');
      retryDraft.current=null;setTargetIds([]);setSelectedAreaIds([]);setAreaByTarget({});
      setVisitProducts({});setVisitNote('');setSearch('');setFilterOpen(false);
      setStep('setup');done();onSaved?.();
    }catch(err:Any){
      if(isGpsError(err))retryDraft.current=null;
      if(mounted.current)setError(err?.code===1?'لازم تمنح صلاحية الموقع لإنهاء الجولة':
        err?.message||'تعذر تحديد الموقع أو حفظ الجولة');
    }finally{
      if(mounted.current)setBusy(false);
    }
  }
  function back(to:TourStep){
    if(busy)return;
    setError('');setStep(to);
  }
  return <Section title="إنهاء جولة جديدة">
     {last&&<Notice kind="success">{last}</Notice>}
    {error&&<Notice kind="error">{error}</Notice>}

    {step==='setup'&&<>
      <h3>نوع الجولة</h3>
      <div className="rep-tour-type-grid" role="group" aria-label="نوع الجولة">
        {[
          {type:'DOCTOR',symbol:'👨‍⚕️',label:'أطباء',text:'زيارات الأطباء'},
          {type:'PHARMACY',symbol:'💊',label:'صيدليات',text:'زيارات الصيدليات'},
          {type:'HOSPITAL',symbol:'🏥',label:'مشافي',text:'زيارات المشافي'}
        ].map(item=><button type="button" key={item.type}
          className={'rep-tour-type'+(type===item.type?' active':'')}
          aria-pressed={type===item.type} onClick={()=>chooseType(item.type)} disabled={busy}>
          <span aria-hidden="true">{item.symbol}</span><strong>{item.label}</strong>
          <small>{item.text}</small></button>)}
      </div>
      <div className="rep-section-heading">
        <h3>اختر منطقة أو أكثر</h3>
        <span className="muted">{areas?areas.length+' مناطق متاحة':'جارٍ تحميل المناطق'}</span>
      </div>
      {(areaError||loadError||overviewError)&&<div className="notice error" role="alert">
        {areaError&&<p>تعذّر تحميل المناطق: {areaError}</p>}
        {loadError&&<p>تعذّر تحميل الجهات: {loadError}</p>}
        {overviewError&&<p>تعذر تحميل إحصائيات المناطق: {overviewError}</p>}
        <button type="button" className="btn small outline"
          onClick={()=>setLoadRetry(value=>value+1)}>إعادة التحميل</button>
      </div>}
      {!areas&&!areaError?<Empty text="جارٍ تحميل المناطق..."/>:
        areas?.length===0?<Empty text="ما في مناطق مخصصة لك، اطلب من المدير إسناد مناطق"/>:
        <div className="rep-tour-area-list">{(areas||[]).map((area:Any)=>{
          const stats=areaStats(area.id);
          return <label className={'rep-tour-area rep-tour-area-legacy'+
            (selectedAreaIds.includes(area.id)?' active':'')} key={area.id}>
            <input type="checkbox" checked={selectedAreaIds.includes(area.id)}
              disabled={busy||Boolean(areaError||loadError)}
              onChange={e=>{
                setSelectedAreaIds(previous=>e.target.checked?
                  [...previous,area.id]:previous.filter(id=>id!==area.id));
                setError('');
              }}/>
            <span className="rep-tour-area-summary">
              <span className="rep-tour-area-top">
                <strong>{area.name}</strong>
                <span className="rep-tour-area-badge">{stats?stats.coverage+'%':
                  overview?'0%':'—'}</span>
              </span>
              <small>{stats?
                stats.doctors+' طبيب • '+stats.unvisited+' غير مزار • '+stats.gradeA+' أطباء A':
                overview?'0 طبيب • 0 غير مزار • 0 أطباء A':
                'جارٍ تحميل إحصائيات المنطقة'}</small>
            </span>
          </label>;
        })}</div>}
      <div className="rep-tour-sticky-actions">
        <span><strong>{selectedAreaIds.length} مناطق</strong>
          <small>{selectedAreaIds.length?
            selectedAreaIds.reduce((sum,id)=>sum+Number(areaStats(id)?.doctors||0),0)+
              ' طبيب • '+selectedAreaIds.reduce((sum,id)=>sum+Number(areaStats(id)?.unvisited||0),0)+
              ' غير مزار':
            'اختر مناطق الجولة أولاً'}</small></span>
        <button type="button" className="btn primary" onClick={proceedToTargets}
          disabled={busy||!areas||!targets||Boolean(areaError||loadError)||
            selectedAreaIds.length===0}>التالي</button>
      </div>
    </>}

    {step==='targets'&&<>
      <h3>اختيار الجهات المزارة</h3>
      <p className="muted">المناطق: {chosenAreas.map((area:Any)=>area.name).join('، ')}</p>
      <div className="rep-tour-search-filter">
        <label className="field">بحث بالاسم أو الاختصاص
          <input value={search} onChange={e=>setSearch(e.target.value)}
            placeholder="ابحث ضمن المناطق المختارة"/>
        </label>
        <div className="rep-legacy-filter-toolbar">
          <button type="button" className="rep-filter-toggle" disabled={busy}
            onClick={()=>setFilterOpen(true)}>
            ⚙️ الفلاتر {activeFilters.length?'('+activeFilters.length+')':''}
          </button>
          {Boolean(activeFilters.length||search)&&<button type="button"
            className="rep-filter-clear" disabled={busy} onClick={resetFilters}>
            ↻ إعادة الضبط
          </button>}
        </div>
        {activeFilters.length>0&&<div className="rep-active-filters">
          {activeFilters.map(filter=><button type="button"
            key={filter.kind+':'+filter.value} disabled={busy}
            onClick={()=>removeFilter(filter.kind,filter.value)}>
            {filter.label} ×
          </button>)}
        </div>}
      </div>
      {(loadError||areaError||workspaceError)&&<div className="notice error" role="alert">
        {workspaceError&&<p>تعذّر تحميل حالة الزيارات بالسايكل: {workspaceError}</p>}
        تعذّر تحديث قائمة الجهات
        <button type="button" className="btn small outline"
          onClick={()=>setLoadRetry(value=>value+1)}>إعادة التحميل</button>
      </div>}
      {!targets&&!loadError?<Empty text="جارٍ تحميل الجهات..."/>:
        !filteredTargets.length?<div className="rep-tour-no-filter-results">
          <Empty text="لا توجد جهات مطابقة ضمن المناطق المختارة والفلاتر المحددة"/>
          {Boolean(activeFilters.length||search)&&<button type="button"
            className="btn small outline" onClick={resetFilters}>
            مسح الفلاتر وعرض جميع الجهات ضمن المناطق
          </button>}
        </div>:
        <div className="check-grid rep-tour-target-grid">{filteredTargets.map((item:Any)=>{
          const possible=matchingAreaIds(item);
          const chosen=targetIds.includes(item.id);
          return <div className="tour-target-card" key={item.id}>
            <label className="check-item">
              <input type="checkbox" checked={chosen}
                disabled={busy||Boolean(loadError||areaError)||
                  (targetIds.length>=maxTargets&&!chosen)}
                onChange={e=>{
                  const selected=e.target.checked;
                  setTargetIds(previous=>selected?
                    (previous.length>=maxTargets?previous:[...previous,item.id]):
                    previous.filter(id=>id!==item.id));
                  setAreaByTarget(previous=>{
                    const next={...previous};
                    if(!selected)delete next[item.id];
                    else if(possible.length===1)next[item.id]=possible[0];
                    return next;
                  });
                  setError('');
                }}/>
              <span className="rep-tour-target-label"><strong>{item.name}</strong>
                <small>{[item.specialty||item.kind||item.category,item.grade?
                  'تصنيف '+item.grade:''].filter(Boolean).join(' • ')}</small>
                {workspace&&<>
                  <small className="rep-tour-target-visit-status">
                    {type==='HOSPITAL'?
                      Number(cycleVisits?.[item.id]||0)<
                        Number(cycleTargets?.[item.id]??item.target??1)?
                        'بحاجة زيارة':'تم استكمال زيارات السايكل':
                      Number(cycleVisits?.[item.id]||0)>0?'تمت الزيارة':'غير مزار'}
                  </small>
                  <small className="rep-tour-target-last-visit">
                    آخر زيارة بالسايكل: <strong>{cycleLastVisits[item.id]||'ما تم الزيارة'}</strong>
                  </small>
                  <small>زيارات السايكل: {Number(cycleVisits?.[item.id]||0)} من
                    {' '}{Number(cycleTargets?.[item.id]??item.target??0)}
                  </small>
                </>}
              </span>
            </label>
            {chosen&&possible.length>1&&<label className="field rep-tour-ambiguous-area">
              الجهة موجودة بأكثر من منطقة مختارة؛ حدد منطقة الزيارة الفعلية
              <select value={areaByTarget[item.id]||''} disabled={busy}
                required onChange={e=>{setAreaByTarget(previous=>({
                  ...previous,[item.id]:e.target.value
                }));setError('');}}>
                <option value="">اختر منطقة الزيارة</option>
                {chosenAreas.filter((area:Any)=>possible.includes(area.id))
                  .map((area:Any)=><option key={area.id} value={area.id}>{area.name}</option>)}
              </select>
            </label>}
          </div>;
        })}</div>}
      <p className="muted">الجهات المحددة: {targetIds.length} / {maxTargets}</p>
      <div className="button-group tour-actions">
        <button type="button" className="btn outline" onClick={()=>back('setup')}>رجوع للمناطق</button>
        {targetIds.length>0&&<button type="button" className="btn outline"
          disabled={busy} onClick={()=>{setTargetIds([]);setAreaByTarget({});}}>
          إلغاء التحديد
        </button>}
        <button type="button" className="btn primary" onClick={proceedToReview}
          disabled={busy||!selectionValid||Boolean(loadError||areaError)}>
          التالي: مراجعة الجولة
        </button>
      </div>
      {filterOpen&&<div className="rep-filter-layer" role="presentation">
        <button type="button" className="rep-filter-overlay" aria-label="إغلاق الفلاتر"
          onClick={()=>setFilterOpen(false)}/>
        <div className="rep-filter-sheet rep-tour-filter-sheet" role="dialog"
          aria-modal="true" aria-label={'فلترة '+typeLabels[type]}>
          <div className="rep-filter-sheet-head">
            <strong>فلترة {typeLabels[type]} الجولة</strong>
            <button type="button" onClick={()=>setFilterOpen(false)}
              aria-label="إغلاق">✕</button>
          </div>
          {type!=='HOSPITAL'&&<div className="rep-filter-section">
            <strong>التصنيف</strong>
            <div className="rep-grade-chips" role="group" aria-label="التصنيفات">
              <button type="button" aria-pressed={filterGrades.length===0}
                className={filterGrades.length===0?'active':''}
                onClick={()=>setFilterGrades([])}>الكل</button>
              {['A','B','C'].map(value=><button key={value} type="button"
                aria-pressed={filterGrades.includes(value)}
                className={filterGrades.includes(value)?'active':''}
                onClick={()=>toggleFilter(value,filterGrades,setFilterGrades)}>
                {value}
              </button>)}
            </div>
          </div>}
          {type!=='DOCTOR'&&<div className="rep-filter-section">
            <strong>{type==='PHARMACY'?'التبعية':'نوع المنشأة'}</strong>
            <div className="rep-legacy-category-options">
              <button type="button" aria-pressed={filterCategories.length===0}
                className={filterCategories.length===0?'active':''}
                onClick={()=>setFilterCategories([])}>الكل</button>
              {categories.map(value=><button key={value} type="button"
                aria-pressed={filterCategories.includes(value)}
                className={filterCategories.includes(value)?'active':''}
                onClick={()=>toggleFilter(value,filterCategories,setFilterCategories)}>
                {value}
              </button>)}
            </div>
          </div>}
          {type!=='PHARMACY'&&<div className="rep-filter-section">
            <strong>الاختصاص</strong>
            <div className="rep-legacy-category-options">
              <button type="button" aria-pressed={filterSpecialties.length===0}
                className={filterSpecialties.length===0?'active':''}
                onClick={()=>setFilterSpecialties([])}>كل الاختصاصات</button>
            </div>
            {!specialties.length?<small className="muted">لا توجد اختصاصات في المناطق المختارة</small>:
              <div className="rep-tour-specialties">
                {specialties.map(value=><label className="rep-legacy-check" key={value}>
                  <input type="checkbox" checked={filterSpecialties.includes(value)}
                    onChange={()=>toggleFilter(value,filterSpecialties,setFilterSpecialties)}/>
                  <span>{value}</span>
                </label>)}
              </div>}
          </div>}
          <div className="rep-filter-section">
            <strong>حالة الزيارة</strong>
            <label className="rep-legacy-check">
              <input type="checkbox" checked={unvisitedOnly} disabled={!workspace}
                onChange={e=>setUnvisitedOnly(e.target.checked)}/>
              <span>{type==='HOSPITAL'?'بحاجة زيارة':
                type==='PHARMACY'?'غير مزارة':'غير مزار'}</span>
            </label>
            {!workspace&&<small className="muted">
              {workspaceError?'تعذر تحميل الزيارات، أعد المحاولة.':
                'جارٍ تحميل زيارات السايكل الحالي...'}
            </small>}
          </div>
          <div className="rep-filter-sheet-actions">
            <button className="btn outline" type="button" onClick={resetFilters}>
              مسح الكل
            </button>
            <button className="btn primary" type="button"
              onClick={()=>setFilterOpen(false)}>
              عرض النتائج ({filteredTargets.length})
            </button>
          </div>
        </div>
      </div>}
    </>}

    {step==='review'&&<>
      <h3>مراجعة الجولة وإنهاؤها</h3>
      <div className="tour-summary">
        <p><strong>النوع:</strong> {typeLabels[type]}</p>
        <p><strong>المناطق ({chosenAreas.length}):</strong> {chosenAreas.map((a:Any)=>a.name).join('، ')}</p>
        <p><strong>الجهات ({selectedTargets.length}):</strong></p>
        <ul>{selectedTargets.map((item:Any)=><li key={item.id}>
          {item.name} — {chosenAreas.find((area:Any)=>area.id===resolvedArea(item))?.name||
            'لم تُحدّد المنطقة'}
        </li>)}</ul>
      </div>

      <div className="tour-products tour-products-global">
        <strong>الأصناف المروّج لها ضمن الجولة</strong>
        <small className="muted">حدد الصنف مرة واحدة، وسجل إجمالي الكمية التي وزعتها خلال الجولة كلها.</small>
        {planError?<Notice kind="error">{planError}</Notice>:
          !plan?<small className="muted">جارٍ تحميل الأصناف...</small>:
          products.length===0?<small className="muted">لا يوجد أصناف مسندة إليك</small>:
          <div className="tour-product-rows">{products.map((product:Any)=>{
            const checked=visitProducts[product.id]!==undefined;
            const maxQuantity=Math.max(0,Math.min(1000000,Math.floor(Number(product.stockQuantity)||0)));
            const changeQuantity=(delta:number)=>setVisitProducts(previous=>{
              if(previous[product.id]===undefined)return previous;
              return {...previous,[product.id]:Math.max(0,Math.min(maxQuantity,previous[product.id]+delta))};
            });
            return <div className={'tour-product-row'+(checked?' active':'')} key={product.id}>
              <label className="tour-product-chip">
                <input type="checkbox" checked={checked} disabled={busy}
                  onChange={event=>setVisitProducts(previous=>{
                    const next={...previous};
                    if(event.target.checked)next[product.id]=0;
                    else delete next[product.id];
                    return next;
                  })}/>
                <span>{product.name} (رصيدك {product.stockQuantity??0})</span>
              </label>
              {checked&&<div className="tour-product-quantity">
                <label htmlFor={'tour-quantity-'+product.id}>الكمية الموزعة</label>
                <div className="tour-quantity-stepper">
                  <input id={'tour-quantity-'+product.id} type="number" min="0" max={maxQuantity} step="1"
                    inputMode="numeric" value={visitProducts[product.id]} disabled={busy}
                    onChange={event=>setVisitProducts(previous=>({
                      ...previous,[product.id]:Math.max(0,Math.min(maxQuantity,
                        Number.parseInt(event.target.value||'0',10)||0))
                    }))}/>
                  <div className="tour-quantity-buttons">
                    <button type="button" aria-label={'زيادة كمية '+product.name}
                      disabled={busy||visitProducts[product.id]>=maxQuantity}
                      onClick={()=>changeQuantity(1)}>▴</button>
                    <button type="button" aria-label={'إنقاص كمية '+product.name}
                      disabled={busy||visitProducts[product.id]<=0}
                      onClick={()=>changeQuantity(-1)}>▾</button>
                  </div>
                </div>
              </div>}
            </div>;
          })}</div>}
      </div>

      <form className="form" onSubmit={save}>
        <label className="field">تاريخ الجولة المختار
          <input type="date" value={visitDate} max={today()}
            onChange={e=>setVisitDate(e.target.value)} required disabled={busy}/>
        </label>
        <label className="field">ملاحظة الجولة (اختيارية)
          <textarea rows={4} maxLength={2000} value={visitNote}
            onChange={e=>setVisitNote(e.target.value)}
            disabled={busy} placeholder="اكتب ملاحظة عن الجولة..."/>
          <small className="muted">تبقى الملاحظة محفوظة مع تفاصيل هذه الجولة ({visitNote.length} / 2000).</small>
        </label>
        <div className="button-group tour-actions">
          <button type="button" className="btn outline" disabled={busy}
            onClick={()=>back('targets')}>رجوع للجهات</button>
          <button type="submit" className="btn primary" disabled={busy||!selectionValid}>
            {busy?'جارٍ إنهاء الجولة...':'إنهاء الجولة'}
          </button>
        </div>
      </form>
    </>}
  </Section>;
}

export {NewVisit};
