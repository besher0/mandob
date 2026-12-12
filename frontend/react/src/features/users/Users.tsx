import {useState} from 'react';
import {Section,Notice,Empty,TextInput,Form} from '../../components/FormPrimitives';
import {ManagerV2RepEditor,CompanyV2UserEditor} from '../../ManagerV2Editors';
import type {Any} from '../../lib/legacyTypes';
import {labels} from '../../lib/appHelpers';
import {post,patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';
import {CompanyModal} from '../company/CompanyModal';
import {RepPreferences,customSpecValues} from '../teams/Teams';

function CompanyEditRep({repId,refresh,done,onClose}:Any){
  const {data:staff,error:staffError}=useData('/users',refresh);
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const {data:areas,error:areasError}=useData('/areas',refresh);
  const {data:products,error:productsError}=useData('/products',refresh);
  const {data:specialties,error:specialtiesError}=useData('/specialties',refresh);
  const rep=staff?.find((item:Any)=>item.id===repId&&item.role==='REP');
  const error=[staffError,teamsError,areasError,productsError,specialtiesError].filter(Boolean).join('، ');
  if(error||!staff||!teams||!areas||!products||!specialties||!rep)
    return <CompanyModal open title="تعديل المندوب" onClose={onClose}>
      {error?<Notice kind="error">{error}</Notice>:staff&&!rep?
        <Notice kind="error">لم يتم العثور على المندوب.</Notice>:<Empty text="جارٍ تحميل بيانات المندوب..."/>}
    </CompanyModal>;
  return <ManagerV2RepEditor key={repId} rep={rep}
    team={teams.find((item:Any)=>item.id===rep.teamId)||null}
    areas={areas} specialties={specialties} companyTeams={teams} companyProducts={products}
    onClose={onClose} onSave={async payload=>{await patch('/users/'+encodeURIComponent(repId),payload);done();}}/>;
}
function CompanyCreateUser({refresh,done,onClose}:Any){
  const {data:teams,error:teamsError}=useData('/teams',refresh);
  const {data:areas,error:areasError}=useData('/areas',refresh);
  const {data:products,error:productsError}=useData('/products',refresh);
  const {data:specialties,error:specialtiesError}=useData('/specialties',refresh);
  return <CompanyV2UserEditor teams={teams||[]} areas={areas||[]} products={products||[]}
    specialties={specialties||[]} loading={!teams||!areas||!products||!specialties}
    loadError={[teamsError,areasError,productsError,specialtiesError].filter(Boolean).join('، ')}
    onClose={onClose} onSave={async payload=>{
      if(payload.role==='SALES_MANAGER')await post('/sales/accounts',{name:payload.name,username:payload.username,password:payload.password});
      else await post('/users',payload);
      done();}}/>;
}
function Users({refresh,done,canCreate,initialEditId=null,editorOnly=false}:Any){
  const {data,error}=useData('/users',refresh),{data:teams}=useData('/teams',refresh),
    {data:areas}=useData('/areas',refresh),{data:products}=useData('/products',refresh),
    {data:specialtyOptions}=useData('/specialties',refresh);
  const [newRole,setNewRole]=useState('REP');
  const [editId,setEditId]=useState<string|null>(initialEditId);
  const [doctorRepId,setDoctorRepId]=useState<string|null>(null);
  const {data:targetDoctors,error:targetError}=useData(
    doctorRepId?'/reps/'+doctorRepId+'/doctors':null,refresh);
  const editing=data?.find((u:Any)=>u.id===editId);
  return <>{!editorOnly&&<Section title="المستخدمون والمندوبون">
    {error&&<Notice kind="error">{error}</Notice>}
    {!data?<Empty text="جارٍ تحميل المستخدمين..."/>:!data.length?<Empty/>:
    <div className="table-wrap"><table><thead><tr>
      <th>الاسم</th><th>المستخدم</th><th>الدور</th><th>الفريق</th><th>المناطق</th><th>الحالة</th>
      {canCreate&&<th>التعديل</th>}<th>الاستهداف</th></tr></thead><tbody>
      {data.map((u:Any)=><tr key={u.id}><td>{u.name}</td><td>{u.username}</td>
        <td>{labels[u.role]||u.role}</td>
        <td>{u.role==='TEAM_MANAGER'?
          (u.managedTeams?.length?u.managedTeams.map((link:Any)=>
            (teams||[]).find((team:Any)=>team.id===link.teamId)?.name).filter(Boolean).join('، '):
            (teams||[]).find((team:Any)=>team.id===u.teamId)?.name)||'—':
          (teams||[]).find((team:Any)=>team.id===u.teamId)?.name||'—'}</td>
        <td>{u.repAreas?.map((r:Any)=>r.area.name).join('، ')||'—'}</td>
        <td>{u.active?'نشط':'موقوف'}</td>
        {canCreate&&<td>{['REP','TEAM_MANAGER'].includes(u.role)?
          <button type="button" className="btn small" onClick={()=>setEditId(u.id)}>تعديل</button>:'—'}</td>}
        <td>{u.role==='REP'?<button className="btn small outline"
          type="button" onClick={()=>setDoctorRepId(u.id)}>أطباء المندوب</button>:'—'}</td>
      </tr>)}</tbody></table></div>}
  </Section>}
  {editorOnly&&initialEditId&&!data&&!error&&<Empty text="جارٍ تحميل بيانات الموظف..."/>}
  {editorOnly&&initialEditId&&error&&<Notice kind="error">{error}</Notice>}
  {editorOnly&&initialEditId&&data&&!editing&&<Notice kind="error">لم يتم العثور على الموظف المطلوب.</Notice>}
  {canCreate&&editing&&<Section title={'تعديل بيانات: '+editing.name}>
    <div key={editing.id}>
      
      <Form onSave={async(fd:FormData)=>{
        if(!teams||!areas||!products)throw Error('بيانات الفرق والمناطق والمنتجات لم تكتمل');
        await patch('/users/'+editing.id,{
          name:val(fd,'name'),
          ...(editing.role==='TEAM_MANAGER'?{
            teamIds:fd.getAll('managerTeamIds').map(String)
          }:{teamId:val(fd,'teamId')||null}),
          dailyTarget:Number(val(fd,'dailyTarget')),
          annualLeaveBalance:Number(val(fd,'annualLeaveBalance')),
          areaIds:fd.getAll('areaIds'),
          active:fd.get('active')==='on',
          ...(editing.role==='REP'?{
            specialtyMode:val(fd,'specialtyMode'),
            customSpecialties:val(fd,'specialtyMode')==='CUSTOM'?customSpecValues(fd):[],
            customProductIds:val(fd,'teamId')?[]:fd.getAll('customProductIds')
          }:{})
        });
        setEditId(null);done();
      }}>
        <div className="form-grid">
          <TextInput name="name" label="الاسم" defaultValue={editing.name}/>
          {editing.role==='TEAM_MANAGER'?
            <div className="field"><strong>الفرق المعينة لهذا المدير</strong>
              <div className="check-grid">{(teams||[]).map((team:Any)=>
                <label className="check-item" key={team.id}>
                  <input name="managerTeamIds" type="checkbox" value={team.id}
                    defaultChecked={editing.managedTeams?.some((link:Any)=>link.teamId===team.id)||
                      (!editing.managedTeams?.length&&editing.teamId===team.id)}/>
                  {team.name}
                </label>)}</div>
            </div>:
            <RepPreferences key={editing.id} teams={teams} products={products}
              specialtyOptions={specialtyOptions||[]}
              initialTeam={editing.teamId} initialMode={editing.specialtyMode}
              initialSpecialties={editing.repSpecialties?.map((r:Any)=>r.specialty)||[]}
              initialProductIds={editing.repProducts?.map((r:Any)=>r.productId)||[]}
              isRep={true}/>}
          <TextInput name="dailyTarget" label="الهدف اليومي" type="number"
            defaultValue={editing.dailyTarget}/>
          <TextInput name="annualLeaveBalance" label="رصيد الإجازات السنوي" type="number"
            defaultValue={editing.annualLeaveBalance}/>
          <label className="check-item"><input type="checkbox" name="active"
            defaultChecked={editing.active}/>الحساب مفعّل</label>
        </div>
        <label className="field">المناطق المخصصة</label>
        <div className="check-grid">{(areas||[]).map((a:Any)=>
          <label className="check-item" key={a.id}><input type="checkbox" name="areaIds"
            value={a.id} defaultChecked={editing.repAreas?.some((r:Any)=>r.areaId===a.id)}/>
            {a.name}</label>)}</div>
      </Form>
      <button type="button" className="btn outline" onClick={()=>setEditId(null)}>إلغاء التعديل</button>
    </div>
  </Section>}
  {canCreate&&(!editorOnly||!initialEditId)&&<Section title="إضافة مستخدم">
    <Form onSave={async(fd:FormData)=>{
      if(!teams||!areas||!products)throw Error('بيانات الفرق والمناطق والمنتجات لم تكتمل');
      await post('/users',{name:val(fd,'name'),username:val(fd,'username'),
        password:val(fd,'password'),role:val(fd,'role'),
        ...(val(fd,'role')==='TEAM_MANAGER'?
          {teamIds:fd.getAll('managerTeamIds').map(String)}:
          {teamId:val(fd,'teamId')||null}),
        areaIds:fd.getAll('areaIds'),
        ...(val(fd,'role')==='REP'?{
          specialtyMode:val(fd,'specialtyMode'),
          customSpecialties:val(fd,'specialtyMode')==='CUSTOM'?customSpecValues(fd):[],
          customProductIds:val(fd,'teamId')?[]:fd.getAll('customProductIds')
        }:{})
      });
      done();
    }}>
      <div className="form-grid">
        <TextInput name="name" label="الاسم"/>
        <TextInput name="username" label="اسم المستخدم"/>
        <TextInput name="password" label="كلمة المرور (12 محرفاً على الأقل)" type="password"/>
        <label className="field">الدور<select name="role" value={newRole}
          onChange={e=>setNewRole(e.target.value)}>
          <option value="REP">مندوب</option>
          <option value="TEAM_MANAGER">مدير فريق</option>
        </select></label>
        {newRole==='TEAM_MANAGER'?
          <div className="field"><strong>الفرق المسؤولة من المدير</strong>
            <div className="check-grid">{(teams||[]).map((team:Any)=>
              <label className="check-item" key={team.id}>
                <input type="checkbox" name="managerTeamIds" value={team.id}/>{team.name}
              </label>)}</div>
          </div>:
          <RepPreferences teams={teams} products={products}
            specialtyOptions={specialtyOptions||[]} isRep={true}/>}
      </div>
      <label className="field">المناطق المخصصة (للمندوب)</label>
      <div className="check-grid">{(areas||[]).map((a:Any)=><label className="check-item" key={a.id}>
        <input type="checkbox" name="areaIds" value={a.id}/>{a.name}</label>)}</div>
    </Form>
  </Section>}
  {!editorOnly&&doctorRepId&&<Section title="الأطباء المستهدفون حسب اختصاصات المندوب">
    
    {targetError&&<Notice kind="error">{targetError}</Notice>}
    {!targetDoctors&&!targetError?<Empty text="تحميل الأطباء..."/>:
      targetDoctors?.length?<div className="table-wrap"><table>
        <thead><tr><th>الطبيب</th><th>الاختصاص</th><th>المناطق</th></tr></thead>
        <tbody>{targetDoctors.map((d:Any)=><tr key={d.id}>
          <td>{d.name}</td><td>{d.specialty}</td>
          <td>{d.doctorAreas?.map((x:Any)=>x.area.name).join('، ')||d.area?.name||'—'}</td>
        </tr>)}</tbody></table></div>:<Empty/>}
    <button type="button" className="btn outline" onClick={()=>setDoctorRepId(null)}>إغلاق</button>
  </Section>}</>;
}

export {CompanyEditRep,CompanyCreateUser,Users};
