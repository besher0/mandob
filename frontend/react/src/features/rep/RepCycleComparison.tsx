import {Notice} from '../../components/FormPrimitives';
import {RefAnalysisHead,RefAnalysisKpis,RefCyclesTable,RefAnalysisEmpty} from '../../RepAnalysisV2Cards';
import type {Any} from '../../lib/legacyTypes';
import {useData} from '../../lib/dataHooks';

function RepCycleComparison({refresh,navigate}:Any){
  const {data,error}=useData('/analytics/cycles',refresh);
  const items=data?.items||[];
  const current=items.find((item:Any)=>item.current)||items[0];
  const previous=items.find((item:Any)=>item!==current);
  return <div className="rep-home rep-analysis-detail rep-analysis-v2-ref">
    <RefAnalysisHead title="مقارنة السايكلات" onBack={()=>navigate('analytics')}/>
    {error&&<Notice kind="error">{error}</Notice>}
    {!data&&!error?<RefAnalysisEmpty>جارٍ تحميل السايكلات...</RefAnalysisEmpty>:
      !items.length?<RefAnalysisEmpty>لا يوجد سايكل محفوظ بعد.</RefAnalysisEmpty>:<>
      <p className="meta ref-analysis-period">
        <bdi>{current?.startDate||'—'} — {current?.endDate||'—'}</bdi>
        {previous?' • مقابل '+previous.startDate+' — '+previous.endDate:''}
      </p>
      <RefAnalysisKpis items={[
        {label:'جولات السايكل الحالي',value:current?.visits??'—'},
        {label:'جهات مزارة',value:current?.targets??'—'},
        {label:'كمية موزعة',value:current?.quantity??'—'}
      ]}/>
      {!previous?
        <RefAnalysisEmpty>لا يوجد سايكل سابق مسند إليك للمقارنة.</RefAnalysisEmpty>:
        <div className="ref-analysis-cycle-comparison">
          <p className="meta">فترة المقارنة السابقة:
            <bdi> {previous.startDate} — {previous.endDate}</bdi>
          </p>
          <RefCyclesTable rows={[
            {label:'الجولات',current:current.visits,previous:previous.visits},
            {label:'الجهات المزارة',current:current.targets,previous:previous.targets},
            {label:'الأطباء المختلفون',current:current.uniqueDoctors,previous:previous.uniqueDoctors},
            {label:'المناطق',current:current.areas,previous:previous.areas},
            {label:'ترويج الأصناف',current:current.productPromotions,
              previous:previous.productPromotions},
            {label:'الكمية',current:current.quantity,previous:previous.quantity}
          ]}/>
        </div>}
      <div className="ref-analysis-cycles-list">
        {items.map((item:Any)=><article className="list-card ref-analysis-list-card"
          key={item.startDate+'-'+item.endDate}>
          <div className="row"><strong>{item.startDate} — {item.endDate}</strong>
            {item.current&&<span className="badge ref-analysis-badge green">الحالي</span>}
          </div>
          <p className="meta">{item.visits} جولات • {item.targets} جهات •
            {item.uniqueDoctors} أطباء • {item.areas} مناطق</p>
          <p className="meta">{item.productPromotions} ترويج • {item.quantity} كمية</p>
        </article>)}
      </div>
    </>}
  </div>;
}

export {RepCycleComparison};
