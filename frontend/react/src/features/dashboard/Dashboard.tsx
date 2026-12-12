import {Section,Notice,Empty} from '../../components/FormPrimitives';
import {useData} from '../../lib/dataHooks';

type DashboardCounts={reps:number;doctors:number;pharmacies:number;hospitals:number;visits:number;pendingLeaves:number};

function Dashboard({refresh}:{refresh:number}){
  const {data,error}=useData<DashboardCounts>('/dashboard',refresh);
  if(error)return <Notice kind="error">{error}</Notice>;
  if(!data)return <Empty text="جارٍ تحميل لوحة التحكم..."/>;
  const items=[['المندوبون',data.reps],['الأطباء',data.doctors],['الصيدليات',data.pharmacies],
    ['المشافي',data.hospitals],['الجولات المسجلة',data.visits],['إجازات بانتظار المراجعة',data.pendingLeaves]];
  return <Section title="نظرة عامة"><div className="stats">{items.map(([label,num])=>
    <div className="stat" key={label}><span>{label}</span><strong>{num}</strong></div>)}</div>
    </Section>;
}

export {Dashboard};
