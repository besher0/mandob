import type {Any} from '../../lib/legacyTypes';

export function RepresentativeRosterTable({rows,visits,lastDates,progressFor,onEdit,onDetails,onToggle,busy=false}:{
  rows:Any[];visits:Map<string,number>;lastDates:Map<string,string>;
  progressFor:(rep:Any)=>number|null;onEdit:(id:string)=>void;onDetails:(id:string)=>void;
  onToggle?:(rep:Any)=>void;busy?:boolean
}){
  return <div className="card table-card manager-table-card manager-v2-roster-table">
    {!rows.length?<p>لا يوجد مندوبون مطابقون</p>:
    <table><thead><tr><th>المندوب</th><th>المناطق</th><th>الزيارات</th>
      <th>تحقيق الخطة</th><th>آخر نشاط</th><th>الحالة</th><th>التفاصيل</th></tr></thead>
      <tbody>{rows.map(rep=>{
        const progress=progressFor(rep);
        const status=<span className={'manager-roster-status '+(rep.active?
          'manager-roster-status-active':'manager-roster-status-inactive')}>{rep.active?'نشط':'غير نشط'}</span>;
        return <tr key={rep.id}>
          <td><div className="rep manager-rep-cell"><div className="avatar">{String(rep.name||'').slice(0,2)}</div>
            <div><b>{rep.name}</b><small>{rep.username}</small></div></div></td>
          <td>{rep.repAreas?.map((link:Any)=>link.area?.name).filter(Boolean).join('، ')||'—'}</td>
          <td>{visits.get(rep.id)??0}</td>
          <td><div className="manager-progress-cell"><div className="progress">
            <i style={{width:(progress||0)+'%'}}/></div><strong>{progress===null?'—':progress+'%'}</strong></div></td>
          <td>{lastDates.get(rep.id)||'لا يوجد نشاط'}</td>
          <td className="manager-roster-status-cell">{onToggle?
            <button className="manager-roster-status-trigger" type="button" disabled={busy} onClick={()=>onToggle(rep)}>{status}</button>:status}</td>
          <td><div className="manager-card-actions">
            <button className="btn secondary" type="button" onClick={()=>onEdit(rep.id)}>تعديل</button>
            <button className="btn" type="button" onClick={()=>onDetails(rep.id)}>عرض التفاصيل</button>
          </div></td>
        </tr>;
      })}</tbody></table>}
  </div>;
}
