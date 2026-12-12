import {useState} from 'react';
import {Section,Notice,Empty,TextInput,SelectInput,Form} from '../../components/FormPrimitives';
import type {Any} from '../../lib/legacyTypes';
import {post,patch} from '../../lib/appData';
import {val} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';

function SampleStockPanel({refresh,done,role}:Any){
  const {data,error}=useData('/sample-stock',refresh);
  const companyAdmin=role==='COMPANY_ADMIN';
  const [operation,setOperation]=useState(companyAdmin?'receive':'to-rep');
  const [teamId,setTeamId]=useState('');
  const [selectedProductId,setSelectedProductId]=useState('');
  const products=(data?.products||[]).filter((product:Any)=>product.active);
  const teams=data?.teams||[],reps=data?.reps||[];
  const balances=data?.balances||[];
  const amount=(productId:string,holderType:string,holderId:string)=>
    balances.find((item:Any)=>item.productId===productId&&
      item.holderType===holderType&&item.holderId===holderId)?.quantity||0;
  const sum=(productId:string,holderType:string)=>
    balances.filter((item:Any)=>item.productId===productId&&item.holderType===holderType)
      .reduce((total:number,item:Any)=>total+item.quantity,0);
  const availableReps=reps.filter((rep:Any)=>rep.active&&rep.teamId===teamId);
  const canAllocate=companyAdmin?teams.length>0:teams.length>0&&reps.some((rep:Any)=>rep.active);
  const availableStock=selectedProductId?companyAdmin?
    amount(selectedProductId,'COMPANY',data?.companyId):
    amount(selectedProductId,'TEAM',teamId):0;
  const teamLabel=(team:Any)=>team.name+
    (team.managerAssignments?.filter((link:Any)=>link.manager?.active)
      .map((link:Any)=>link.manager.name).length?
      ' — '+team.managerAssignments.filter((link:Any)=>link.manager?.active)
        .map((link:Any)=>link.manager.name).join('، '):' — بلا مدير فعال');
  const renderDistribution=()=> (
      <div className="card section">
        <h3>{companyAdmin?'استلام أو توزيع عينات':'توزيع عينات لمندوب'}</h3>
        {companyAdmin&&<label className="field">العملية
          <select value={operation} onChange={event=>setOperation(event.target.value)}>
            <option value="receive">تسجيل كمية واردة إلى الشركة</option>
            <option value="to-team">تسليم كمية لمدير فريق</option>
          </select></label>}
        <Form key={operation} onSave={async(fd:FormData)=>{
          const body:Any={productId:val(fd,'productId'),quantity:Number(val(fd,'quantity'))};
          if(operation==='to-team')body.teamId=val(fd,'teamId');
          if(!companyAdmin){body.teamId=teamId;body.repId=val(fd,'repId');}
          await post('/sample-stock/'+operation,body);
          done();
        }}>
          <div className="form-grid">
            <label className="field">الصنف
              <select name="productId" value={selectedProductId} required
                onChange={event=>setSelectedProductId(event.target.value)}>
                <option value="">اختر الصنف</option>
                {products.map((p:Any)=><option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            {companyAdmin&&operation==='to-team'&&
              <SelectInput name="teamId" label="الفريق المستلم (مدير الفريق)"
                options={teams.map((team:Any)=>({value:team.id,label:teamLabel(team)}))}/>}
            {!companyAdmin&&<>
              <label className="field">الفريق المصدر
                <select required value={teamId} onChange={e=>setTeamId(e.target.value)}>
                  <option value="">اختر الفريق</option>
                  {teams.map((team:Any)=><option key={team.id} value={team.id}>
                    {teamLabel(team)}</option>)}
                </select></label>
              <SelectInput key={teamId} name="repId" label="المندوب المستلم"
                options={availableReps.map((rep:Any)=>({value:rep.id,label:rep.name}))}/>
            </>}
            <label className="field">الكمية<input name="quantity" type="number" min="1"
              max={operation==='receive'?1000000:availableStock} step="1" required/></label>
          </div>
          {(operation==='to-team'||!companyAdmin)&&<small className="muted">
            الرصيد المتاح للتوزيع من {companyAdmin?'الشركة':'الفريق المحدد'}:
            <strong> {availableStock} عينة</strong>{companyAdmin&&'. يجب أن يكون الصنف مسنداً للفريق.'}
          </small>}
        </Form>
        {!canAllocate&&operation!=='receive'&&<Notice>
          لا توجد فرق أو مندوبون مهيؤون للتوزيع بعد.</Notice>}
      </div>
  );
  return <Section title={companyAdmin?'مخزون العينات وتوزيعه على مدراء الفرق':
    'مخزون عينات الفرق وتوزيعه على المندوبين'}>
    {companyAdmin&&<p className="muted">الأرصدة تخص عينات التوزيع ضمن الجولات، وليست طلبات المبيعات.
      لا يمكن تسليم كمية أكبر من الرصيد المتاح، وكل حركة تحفظ بسجل مستقل.</p>}
    {error&&<Notice kind="error">{error}</Notice>}
    {!data&&!error?<Empty text="جارٍ تحميل رصيد العينات..."/>:data&&<>
      {!companyAdmin&&renderDistribution()}
      <div className="table-wrap"><table><thead><tr>
        <th>الصنف</th>
        <th>{companyAdmin?'مستودع الشركة':'رصيد الفرق'}</th>
        <th>{companyAdmin?'لدى الفرق':'لدى المندوبين'}</th>
        {companyAdmin&&<th>لدى المندوبين</th>}
      </tr></thead><tbody>{(data.products||[]).map((product:Any)=>
        <tr key={product.id}><td>{product.name}{!product.active&&
          <small className="muted"> (غير فعال)</small>}</td>
          <td>{companyAdmin?amount(product.id,'COMPANY',data.companyId):
            sum(product.id,'TEAM')}</td>
          <td>{companyAdmin?sum(product.id,'TEAM'):sum(product.id,'REP')}</td>
          {companyAdmin&&<td>{sum(product.id,'REP')}</td>}
        </tr>)}</tbody></table></div>
      {!data.products?.length&&<Empty text="أضف صنفاً أولاً لتسجيل العينات"/>}
      <div className="table-wrap">
        <h3>{companyAdmin?'تفاصيل العهد المسلّمة للفرق':'تفاصيل أرصدة المندوبين'}</h3>
        {balances.some((row:Any)=>row.quantity>0&&
          row.holderType===(companyAdmin?'TEAM':'REP'))?
          <table><thead><tr><th>{companyAdmin?'الفريق والمدير':'المندوب'}</th>
            <th>الصنف</th><th>الرصيد المتبقي</th></tr></thead>
            <tbody>{balances.filter((row:Any)=>row.quantity>0&&
              row.holderType===(companyAdmin?'TEAM':'REP')).map((row:Any)=>
              <tr key={row.holderId+':'+row.productId}>
                <td>{companyAdmin?
                  teamLabel(teams.find((team:Any)=>team.id===row.holderId)||{name:'فريق سابق'}):
                  reps.find((rep:Any)=>rep.id===row.holderId)?.name||'مندوب سابق'}</td>
                <td>{data.products.find((p:Any)=>p.id===row.productId)?.name||'صنف سابق'}</td>
                <td><strong>{row.quantity}</strong></td>
              </tr>)}</tbody>
          </table>:<Empty text="لم تُوزع عينات لهذه الجهات حتى الآن"/>}
      </div>
      {companyAdmin&&renderDistribution()}
    </>}
  </Section>;
}

const productPriorityLabels:Record<string,string>={
  PRIMARY:'أولوية أولى',SECONDARY:'أولوية ثانية',SUPPORT:'داعم'};
function Products({refresh,done,showStock=true}:Any){
  const {data,error}=useData('/products',refresh);
  const [editingId,setEditingId]=useState('');
  const editing=(data||[]).find((product:Any)=>product.id===editingId);
  const specialtiesFrom=(input:string)=>[...new Set(input.split(/[,،]/)
    .map(value=>value.trim()).filter(Boolean))];
  return <><Section title="المنتجات الطبية وأولوياتها">
    {error&&<Notice kind="error">{error}</Notice>}
    {!data?<Empty text="جارٍ تحميل المنتجات..."/>:!data.length?<Empty/>:
      <div className="table-wrap"><table><thead><tr>
        <th>المنتج</th><th>المادة الفعالة</th><th>الأولوية</th>
        <th>الاختصاصات المستهدفة</th><th>الحالة</th><th>إجراء</th>
      </tr></thead><tbody>{data.map((p:Any)=><tr key={p.id}>
        <td>{p.name}</td><td>{p.activeIngredient||'—'}</td>
        <td><span className={'rep-priority-badge '+(p.priority||'SUPPORT')}>
          {productPriorityLabels[p.priority]||'داعم'}</span></td>
        <td>{p.targetSpecialties?.join(' • ')||'—'}</td>
        <td>{p.active?'نشط':'غير نشط'}</td>
        <td><button className="btn small" type="button" onClick={()=>setEditingId(p.id)}>
          تعديل الصنف</button></td>
      </tr>)}</tbody></table></div>}
  </Section>
  {editing&&<Section title={'تعديل الصنف: '+editing.name}>
    <div key={editing.id}><Form onSave={async(fd:FormData)=>{
      await patch('/products/'+encodeURIComponent(editing.id),{
        name:val(fd,'name'),activeIngredient:val(fd,'activeIngredient')||null,
        active:val(fd,'active')==='true',priority:val(fd,'priority'),
        targetSpecialties:specialtiesFrom(val(fd,'targetSpecialties'))});
      setEditingId('');done();
    }}>
      <div className="form-grid">
        <TextInput name="name" label="اسم الصنف" defaultValue={editing.name}/>
        <TextInput name="activeIngredient" label="المادة الفعالة" required={false}
          defaultValue={editing.activeIngredient||''}/>
        <label className="field">الأولوية
          <select name="priority" defaultValue={editing.priority||'SUPPORT'}>
            {Object.entries(productPriorityLabels).map(([code,label])=>
              <option key={code} value={code}>{label}</option>)}</select>
        </label>
        <label className="field">الحالة
          <select name="active" defaultValue={String(Boolean(editing.active))}>
            <option value="true">نشط</option><option value="false">موقوف</option>
          </select>
        </label>
        <label className="field">الاختصاصات المستهدفة
          <input name="targetSpecialties"
            defaultValue={(editing.targetSpecialties||[]).join('، ')}
            placeholder="مثال: قلبية، داخلية، أوعية"/>
        </label>
      </div>
    </Form></div>
    <button className="btn outline" type="button"
      onClick={()=>setEditingId('')}>إلغاء</button>
  </Section>}
  <Section title="إضافة صنف جديد">
    <Form onSave={async(fd:FormData)=>{
      await post('/products',{name:val(fd,'name'),
        activeIngredient:val(fd,'activeIngredient')||null,
        priority:val(fd,'priority')||'SUPPORT',
        targetSpecialties:specialtiesFrom(val(fd,'targetSpecialties'))});
      done();
    }}>
      <div className="form-grid">
        <TextInput name="name" label="اسم المنتج"/>
        <TextInput name="activeIngredient" label="المادة الفعالة" required={false}/>
        <label className="field">الأولوية
          <select name="priority" defaultValue="SUPPORT">
            {Object.entries(productPriorityLabels).map(([code,label])=>
              <option key={code} value={code}>{label}</option>)}</select>
        </label>
        <TextInput name="targetSpecialties" label="الاختصاصات المستهدفة (مفصولة بفاصلة)"
          placeholder="قلبية، داخلية، أوعية" required={false}/>
      </div>
    </Form>
  </Section>
  {showStock&&<SampleStockPanel role="COMPANY_ADMIN" refresh={refresh} done={done}/>}</>;
}

export {SampleStockPanel,Products};
