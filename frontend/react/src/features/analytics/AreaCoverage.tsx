import {Section,Notice,Empty} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {useData} from '../../lib/dataHooks';

function AreaCoverage({refresh}:Any){
  const {data,error}=useData('/analytics/area-coverage',refresh);
  if(error)return <Section title="تغطية المناطق"><Notice kind="error">{error}</Notice></Section>;
  if(!data)return <Section title="تغطية المناطق"><Empty text="جارٍ حساب تغطية المناطق..."/></Section>;
  return <Section title="نسبة تغطية المناطق">
    <Notice>كل زيارة تُنسب لمنطقة واحدة محددة عند تسجيلها.
      الطبيب المرتبط بمنطقتين يظهر ضمن هدف كل منطقة، لكن هدف الفريق الإجمالي
      يحسب الطبيب مرة واحدة فقط. التغطية مبنية على أهداف الفريق خلال الدورة،
      وليست مجموع الأهداف الفردية للمندوبين.</Notice>
    <p className="muted">الدورة: {data.cycleStart||'—'} إلى {data.cycleEnd||'—'}</p>
    {data.unattributedHistoricalVisits>0&&<Notice kind="error">
      يوجد {data.unattributedHistoricalVisits} زيارة طبيب قديمة دون منطقة محفوظة.
      لم نوزّعها تلقائياً على المناطق؛ تبقى ضمن إنجاز الفريق الإجمالي فقط.
    </Notice>}
    {!data.areas.length?<Empty text="لا توجد مناطق أو أهداف متاحة للتغطية"/>:
      <div className="table-wrap"><table><thead><tr>
        <th>الفريق</th><th>المنطقة</th><th>الأطباء</th><th>غير مزار</th>
        <th>زيارات منجزة / مطلوبة</th><th>التغطية</th>
      </tr></thead><tbody>{data.areas.map((row:Any)=><tr key={row.groupKey+':'+row.areaId}>
        <td>{row.teamName}</td><td>{row.areaName}</td>
        <td>{row.doctors}</td><td>{row.unvisited}</td>
        <td>{row.done} / {row.target}</td><td>
          <strong>{row.coverage}%</strong>
          <div className="meter"><span style={{width:row.coverage+'%'}}/></div>
        </td>
      </tr>)}</tbody></table></div>}
    <h3>إجمالي الفريق — كل طبيب مرة واحدة</h3>
    <div className="card-grid">{data.teamTotals.map((row:Any)=>
      <div key={row.groupKey} className="mini-card">
        <strong>{row.teamName}</strong>
        <span>{row.doctors} طبيب • {row.done} / {row.target} زيارة</span>
        <strong>{row.coverage}%</strong>
      </div>)}</div>
    <p className="muted">ما بصير نجمع مطلوب المناطق لاستخراج مطلوب الفريق، لأن الطبيب
      المرتبط بأكثر من منطقة رح يتكرر. إجمالي الفريق محسوب من الأطباء الفريدين.</p>
  </Section>;
}

export {AreaCoverage};
