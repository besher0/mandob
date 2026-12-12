import {useEffect,useState} from 'react';
import {Notice,Empty} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {useData,useCompleteMedicalDirectory} from '../../lib/dataHooks';
import {useCloseOnEscape} from '../../hooks/useCloseOnEscape';
import {saveStoredTourFilters,loadStoredTourFilters} from '../visits/tourFilters';

function RepMedicalDirectory({kind,refresh,user,onBeginTour,navigate}:Any){
  const type=kind==='doctors'?'DOCTOR':kind==='pharmacies'?'PHARMACY':'HOSPITAL';
  const title=kind==='doctors'?'الأطباء':kind==='pharmacies'?'الصيدليات':'المشافي';
  const singular=kind==='doctors'?'الطبيب':kind==='pharmacies'?'الصيدلية':'المشفى';
  const emoji=kind==='doctors'?'👨‍⚕️':kind==='pharmacies'?'💊':'🏥';
  const [search,setSearch]=useState('');
  const [initialFilters]=useState(()=>loadStoredTourFilters(user.id,type));
  const [areaId,setAreaId]=useState(()=>{
    try{return window.localStorage.getItem('mandob:directory-area:'+user.id+':'+type)||'';}
    catch{return '';}
  });
  const [grades,setGrades]=useState<string[]>(initialFilters.grades);
  const [categoriesSelected,setCategoriesSelected]=useState<string[]>(initialFilters.categories);
  const [specialtiesSelected,setSpecialtiesSelected]=useState<string[]>(initialFilters.specialties);
  const [unvisitedOnly,setUnvisitedOnly]=useState(initialFilters.unvisitedOnly);
  const [filterOpen,setFilterOpen]=useState(false);
  useCloseOnEscape(filterOpen,()=>setFilterOpen(false));
  const [page,setPage]=useState(0);
  const pageSize=50;
  useEffect(()=>{
    saveStoredTourFilters(user.id,type,{grades,specialties:specialtiesSelected,
      categories:categoriesSelected,unvisitedOnly},areaId);
  },[user.id,type,grades,specialtiesSelected,categoriesSelected,unvisitedOnly,areaId]);
  useEffect(()=>setPage(0),[grades,specialtiesSelected,categoriesSelected,unvisitedOnly]);
  const {data:areas,error:areaError}=useData('/areas',refresh);
  const {data:workspace,error:workspaceError}=useData('/rep-workspace-summary',refresh);
  const {data:specialtyOptions}=useData(type==='PHARMACY'?null:'/specialties',refresh);
  // Load the representative-authorized directory once before filtering; applying
  // client filters after server pagination incorrectly misses later-page matches.
  // Paginate the filtered result rather than the unfiltered API window.
  const params=new URLSearchParams();
  if(search.trim())params.set('search',search.trim());
  if(areaId)params.set('areaId',areaId);
  const {data,error}=useCompleteMedicalDirectory('/'+kind+'?'+params.toString(),refresh);
  const visitCounts=workspace?.visitCounts?.[kind]||{};
  const lastVisitDates=workspace?.lastVisitDates?.[kind]||{};
  const visitTargets=workspace?.visitTargets?.[kind]||{};
  const visitedCount=(item:Any)=>Number(visitCounts[item.id]||0);
  const visitTarget=(item:Any)=>Number(visitTargets[item.id]??item.target??0);
  const lastVisit=(item:Any)=>lastVisitDates[item.id]||'ما تم الزيارة';
  const needsVisit=(item:Any)=>kind==='hospitals'?
    visitedCount(item)<Math.max(1,visitTarget(item)):visitedCount(item)===0;
  const specialties=[...new Set<string>([...(specialtyOptions||[]),
    ...(data||[]).map((item:Any)=>String(item.specialty||'').trim())
  ].filter((value:string)=>Boolean(value)))].sort((a,b)=>a.localeCompare(b,'ar'));
  const categories=kind==='pharmacies'?['مستقلة','نقابية','مستوصف','مشفى','حكومية']:
    kind==='hospitals'?['حكومي','خاص','تخصصي','مركز طبي']:[];
  const shown=(data||[]).filter((item:Any)=>
    (!grades.length||grades.includes(item.grade))&&
    (!categoriesSelected.length||categoriesSelected.includes(
      String(kind==='pharmacies'?item.kind:item.category||'')))&&
    (!specialtiesSelected.length||specialtiesSelected.includes(item.specialty))&&
    (!unvisitedOnly||(workspace&&needsVisit(item))));
  const visiblePage=shown.slice(page*pageSize,(page+1)*pageSize);
  const totalPages=Math.max(1,Math.ceil(shown.length/pageSize));
  const summary=workspace?.[kind];
  const gradeALabel=kind==='doctors'?'أطباء A':kind==='pharmacies'?'فئة A':'مشفى خاص';
  const gradeACount=kind==='hospitals'?summary?.privateCount:summary?.gradeA;
  const secondLabel=kind==='hospitals'?'بحاجة زيارة':
    kind==='pharmacies'?'غير مزارة':'غير مزار';
  const secondCount=kind==='hospitals'?summary?.needsVisit:summary?.unvisited;
  const areaLabel=(areas||[]).find((a:Any)=>a.id===areaId)?.name||'منطقة محددة';
  const activeFilters=[
    ...grades.map(value=>({kind:'grade',value,label:'تصنيف '+value})),
    ...categoriesSelected.map(value=>({kind:'category',value,label:value})),
    ...specialtiesSelected.map(value=>({kind:'specialty',value,label:value})),
    ...(unvisitedOnly?[{kind:'status',value:'unvisited',label:secondLabel}]:[]),
    ...(areaId?[{kind:'area',value:areaId,label:areaLabel}]:[])
  ];
  const linkedAreaNames=(item:Any)=>kind==='doctors'&&item.doctorAreas?.length?
    [...new Set(item.doctorAreas.map((link:Any)=>link.area?.name).filter(Boolean))].join('، '):
    item.area?.name||'منطقة غير محددة';
  function resetFilters(){
    setSearch('');setAreaId('');setGrades([]);setCategoriesSelected([]);
    setSpecialtiesSelected([]);setUnvisitedOnly(false);setPage(0);setFilterOpen(false);
  }
  function toggleOption(value:string,setter:Any){
    setter((current:string[])=>current.includes(value)?
      current.filter(item=>item!==value):[...current,value]);
  }
  function removeFilter(kind:string,value:string){
    if(kind==='grade')setGrades(old=>old.filter(x=>x!==value));
    if(kind==='category')setCategoriesSelected(old=>old.filter(x=>x!==value));
    if(kind==='specialty')setSpecialtiesSelected(old=>old.filter(x=>x!==value));
    if(kind==='status')setUnvisitedOnly(false);
    if(kind==='area')setAreaId('');
    setPage(0);
  }
  return <div className="rep-medical-page rep-legacy-directory">
    <div className="rep-legacy-page-head">
      <h2>{title}</h2>
      <button className="rep-legacy-back" type="button"
        onClick={()=>navigate('dashboard')}>← الرجوع للرئيسية</button>
    </div>
    <div className={'rep-medical-hero rep-legacy-entity-hero '+kind}>
      <div><h2>دليل {title}</h2>
        <p>{kind==='doctors'?'ابحث وصنّف واختر زياراتك القادمة بسهولة.':
          kind==='pharmacies'?'الصيدليات ضمن مناطقك وتصنيفات الأولوية.':
          'المشافي العامة والخاصة والمراكز التخصصية ضمن مناطقك.'}</p>
      </div>
      <span aria-hidden="true" className="rep-medical-hero-icon">{emoji}</span>
    </div>
    <div className="rep-medical-stats rep-legacy-stats-row">
      <div><strong>{summary?.total??'—'}</strong><small>إجمالي {title}</small></div>
      <div><strong>{secondCount??'—'}</strong><small>{secondLabel}</small></div>
      <div><strong>{gradeACount??'—'}</strong><small>{gradeALabel}</small></div>
    </div>
    {(error||areaError||workspaceError)&&<Notice kind="error">
      {[error,areaError,workspaceError].filter(Boolean).join('، ')}
    </Notice>}
    <div className="rep-legacy-search-bar">
      <input aria-label={'بحث عن '+singular} value={search}
        onChange={event=>{setSearch(event.target.value);setPage(0);}}
        placeholder={'ابحث باسم '+singular+' أو الاختصاص أو المنطقة'}/>
    </div>
    <div className="rep-legacy-filter-toolbar">
      <button type="button" className="rep-filter-toggle"
        onClick={()=>setFilterOpen(true)}>
        ⚙️ الفلاتر {activeFilters.length?'('+activeFilters.length+')':''}
      </button>
      {Boolean(activeFilters.length||search)&&<button type="button" className="rep-filter-clear"
        onClick={resetFilters}>↻ إعادة الضبط</button>}
    </div>
    {activeFilters.length>0&&<div className="rep-active-filters">
      {activeFilters.map(filter=><button key={filter.kind+':'+filter.value}
        type="button" aria-label={'إزالة فلتر '+filter.label}
        onClick={()=>removeFilter(filter.kind,filter.value)}>
        {filter.label} ×
      </button>)}
    </div>}
    {!data&&!error?<Empty text={'جارٍ تحميل '+title+'...'}/>:
      !shown.length?<Empty text="لا توجد نتائج ضمن الفلاتر الحالية"/>:
      <div className="rep-medical-list">{visiblePage.map((item:Any)=>
        <div className="rep-medical-card" key={item.id}>
          <div className="rep-medical-card-head">
            <span className="rep-medical-mini-icon" aria-hidden="true">{emoji}</span>
            <span><strong>{item.name}</strong>
              <small>{item.specialty||item.kind||item.category||'—'}</small></span>
            {item.grade&&<span className={'rep-grade rep-grade-'+item.grade}>{item.grade}</span>}
          </div>
          <div className="rep-medical-meta">📍 {linkedAreaNames(item)}</div>
          {workspace&&<div className="rep-legacy-cycle-visits">
            <div className="rep-legacy-visit-status">
              <span className={needsVisit(item)?'pending':'visited'}>
                {needsVisit(item)?secondLabel:'تمت الزيارة'}
              </span>
            </div>
            <div className="rep-legacy-cycle-last">
              <small>آخر زيارة بالسايكل:</small>
              <strong>{lastVisit(item)}</strong>
            </div>
            <div className="rep-legacy-cycle-count">
              <small>زيارات السايكل:</small>
              <strong>{visitedCount(item)} من {visitTarget(item)}</strong>
            </div>
            {visitTarget(item)>0&&<div className="rep-legacy-cycle-progress"
              role="progressbar" aria-label="نسبة زيارات السايكل"
              aria-valuemin={0} aria-valuemax={visitTarget(item)}
              aria-valuenow={Math.min(visitedCount(item),visitTarget(item))}>
              <span style={{width:Math.min(100,
                Math.round(visitedCount(item)/visitTarget(item)*100))+'%'}}/>
            </div>}
          </div>}
        </div>)}</div>}
    <div className="rep-medical-pagination">
      <button className="btn small outline" type="button" disabled={page===0}
        onClick={()=>setPage(v=>Math.max(0,v-1))}>السابقة</button>
      <span>الصفحة {page+1} من {totalPages} • {shown.length} نتيجة</span>
      <button className="btn small outline" type="button"
        disabled={!data||page>=totalPages-1}
        onClick={()=>setPage(v=>v+1)}>التالية</button>
    </div>
    {filterOpen&&<div className="rep-filter-layer" role="presentation">
      <button type="button" className="rep-filter-overlay" aria-label="إغلاق الفلاتر"
        onClick={()=>setFilterOpen(false)}/>
      <div className="rep-filter-sheet" role="dialog" aria-modal="true"
        aria-label={'فلترة '+title}>
        <div className="rep-filter-sheet-head">
          <strong>فلترة {title}</strong>
          <button type="button" onClick={()=>setFilterOpen(false)} aria-label="إغلاق">✕</button>
        </div>
        <label className="rep-filter-label">المنطقة
          <select value={areaId} onChange={e=>{setAreaId(e.target.value);setPage(0);}}>
            <option value="">كل المناطق</option>
            {(areas||[]).map((area:Any)=><option key={area.id} value={area.id}>
              {area.name}</option>)}
          </select>
        </label>
        {kind!=='hospitals'&&<div className="rep-filter-section">
          <strong>التصنيف</strong>
          <div className="rep-grade-chips">
            <button type="button" className={!grades.length?'active':''}
              aria-pressed={!grades.length} onClick={()=>setGrades([])}>الكل</button>
            {['A','B','C'].map(value=><button key={value} type="button"
              className={grades.includes(value)?'active':''}
              aria-pressed={grades.includes(value)}
              onClick={()=>toggleOption(value,setGrades)}>{value}</button>)}
          </div>
        </div>}
        {categories.length>0&&<div className="rep-filter-section">
          <strong>{kind==='hospitals'?'نوع المنشأة':'التبعية'}</strong>
          <div className="rep-legacy-category-options">
            <button type="button" className={!categoriesSelected.length?'active':''}
              aria-pressed={!categoriesSelected.length}
              onClick={()=>setCategoriesSelected([])}>الكل</button>
            {categories.map(value=><button type="button" key={value}
              className={categoriesSelected.includes(value)?'active':''}
              aria-pressed={categoriesSelected.includes(value)}
              onClick={()=>toggleOption(value,setCategoriesSelected)}>{value}</button>)}
          </div>
        </div>}
        {kind!=='pharmacies'&&<div className="rep-filter-section">
          <strong>الاختصاص</strong>
          <div className="rep-legacy-category-options">
            <button type="button" className={!specialtiesSelected.length?'active':''}
              aria-pressed={!specialtiesSelected.length}
              onClick={()=>setSpecialtiesSelected([])}>كل الاختصاصات</button>
          </div>
          <div className="rep-tour-specialties">
            {specialties.map(value=><label className="rep-legacy-check" key={value}>
              <input type="checkbox" checked={specialtiesSelected.includes(value)}
                onChange={()=>toggleOption(value,setSpecialtiesSelected)}/>
              <span>{value}</span>
            </label>)}
          </div>
        </div>}
        <label className="rep-legacy-check">
          <input type="checkbox" checked={unvisitedOnly} disabled={!workspace}
            onChange={e=>setUnvisitedOnly(e.target.checked)}/>
          <span>{secondLabel} فقط</span>
        </label>
        <div className="rep-filter-sheet-actions">
          <button className="btn outline" type="button" onClick={resetFilters}>إعادة الضبط</button>
          <button className="btn primary" type="button"
            onClick={()=>{setPage(0);setFilterOpen(false);}}>عرض النتائج</button>
        </div>
      </div>
    </div>}
  </div>;
}

export {RepMedicalDirectory};
