import {useEffect,useState,useRef} from 'react';
import {Section,Notice,Empty,TextInput,SpecialtyMultiPicker,SelectInput,Form} from '../../components/FormPrimitives';
import {ManagerV2TeamEditor} from '../../ManagerV2Editors';
import type {Any} from '../../lib/legacyTypes';
import {post,patch} from '../../lib/appData';
import {val,selectedSpecialties} from '../../lib/formValues';
import {useData} from '../../lib/dataHooks';

function Teams({refresh,done,onCreated,managementModal=false}:Any){
  const {data,error}=useData('/teams',refresh);
  const {data:provinces}=useData('/provinces',refresh);
  const {data:products, error:productError}=useData('/products',refresh);
  const {data:specialtyOptions,error:specialtyError}=useData('/specialties',refresh);
  const [editId,setEditId]=useState<string|null>(null);
  const editing=data?.find((t:Any)=>t.id===editId);
  const [creating,setCreating]=useState(false);
  const editorRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(managementModal&&editing)editorRef.current?.scrollIntoView({block:'start',behavior:'smooth'});
  },[managementModal,editId,creating,Boolean(editing)]);
  return <>
    <Section title="الفرق">
      {managementModal&&<div className="company-team-management-actions"><button type="button" className="btn primary" onClick={()=>{setEditId(null);setCreating(true)}}>+ إضافة فريق</button></div>}
      {error&&<Notice kind="error">{error}</Notice>}
      {!data?<Empty text="جارٍ تحميل الفرق..."/>:!data.length?<Empty/>:
        <div className="card-grid">{data.map((t:Any)=>
          <div className="mini-card" key={t.id}>
            <strong>{t.name}</strong>
            <small>المحافظة: {t.province?.name||'غير محددة'}</small>
            <span>{t._count?.users||0} مستخدمين</span>
            <small>الاختصاصات: {t.specialties?.map((x:Any)=>x.specialty).join('، ')||'لا توجد'}</small>
            <small>المنتجات: {t.products?.map((x:Any)=>x.product.name).join('، ')||'لا توجد'}</small>
            <button className="btn small" type="button" onClick={()=>{setCreating(false);setEditId(t.id)}}>
              تعديل الفريق
            </button>
          </div>
        )}</div>}
    </Section>
    {specialtyError&&<Notice kind="error">تعذر تحميل قائمة الاختصاصات: {specialtyError}</Notice>}
    {editing&&<Section title={'تعديل الفريق: '+editing.name}>
      
      <div key={editing.id} ref={managementModal?editorRef:undefined}>
        <Form onSave={async(fd:FormData)=>{
          if(!products||productError)throw Error('لا يمكن حفظ الفريق قبل تحميل المنتجات بنجاح');
          await patch('/teams/'+editing.id,{
            name:val(fd,'name'),
            provinceId:val(fd,'provinceId')||null,
            specialties:selectedSpecialties(fd,'specialties'),
            productIds:fd.getAll('productIds')
          });
          setEditId(null);done();
        }}>
          <div className="form-grid">
            <TextInput name="name" label="اسم الفريق" defaultValue={editing.name}/>
            <SelectInput name="provinceId" label="المحافظة" required={false}
              defaultValue={editing.provinceId||''} placeholder="غير محددة"
              options={(provinces||[]).map((p:Any)=>({value:p.id,label:p.name}))}/>
            <SpecialtyMultiPicker key={editing.id} name="specialties"
              label="اختصاصات الفريق" options={specialtyOptions||[]}
              initial={editing.specialties?.map((x:Any)=>x.specialty)||[]}/>
          </div>
          <label className="field">المنتجات المخصصة للفريق</label>
          {productError&&<Notice kind="error">{productError}</Notice>}
          {!products?<Empty text="جارٍ تحميل المنتجات..."/>:
            <div className="check-grid">{products.filter((p:Any)=>p.active).map((p:Any)=>
              <label className="check-item" key={p.id}>
                <input type="checkbox" name="productIds" value={p.id}
                  defaultChecked={editing.products?.some((x:Any)=>x.productId===p.id)}/>
                {p.name}
              </label>)}</div>}
        </Form>
        <button type="button" className="btn outline" onClick={()=>setEditId(null)}>إلغاء التعديل</button>
      </div>
    </Section>}
    {creating&&managementModal&&<ManagerV2TeamEditor team={null}
      products={products||[]} specialties={specialtyOptions||[]} companyProvinces={provinces||[]}
      loading={!products||!specialtyOptions||!provinces}
      loadError={[productError,specialtyError].filter(Boolean).join('، ')}
      onClose={()=>setCreating(false)}
      onSave={async payload=>{
        await post('/teams',payload);setCreating(false);done();onCreated?.();
      }}/>}
    {!managementModal&&<Section title="إنشاء فريق">
      <div ref={managementModal?editorRef:undefined}>
      <Form onSave={async(fd:FormData)=>{
        if(!products||productError)throw Error('لا يمكن إنشاء الفريق قبل تحميل المنتجات بنجاح');
        if(!val(fd,'provinceId'))throw Error('اختر محافظة الفريق');
        await post('/teams',{
          name:val(fd,'name'),provinceId:val(fd,'provinceId'),
          specialties:selectedSpecialties(fd,'specialties'),
          productIds:fd.getAll('productIds')
        });
        done();onCreated?.();
      }}>
        <div className="form-grid">
          <TextInput name="name" label="اسم الفريق"/>
          <SelectInput name="provinceId" label="المحافظة"
            options={(provinces||[]).map((p:Any)=>({value:p.id,label:p.name}))}/>
          <SpecialtyMultiPicker name="specialties"
            label="اختصاصات الفريق" options={specialtyOptions||[]}/>
        </div>
        <label className="field">المنتجات المخصصة للفريق</label>
        {productError&&<Notice kind="error">{productError}</Notice>}
        {!products?<Empty text="جارٍ تحميل المنتجات..."/>:
          <div className="check-grid">{products.filter((p:Any)=>p.active).map((p:Any)=>
            <label className="check-item" key={p.id}>
              <input type="checkbox" name="productIds" value={p.id}/>{p.name}
            </label>)}</div>}
      </Form>
      </div>
      {managementModal&&<button type="button" className="btn outline" onClick={()=>setCreating(false)}>إلغاء</button>}
    </Section>}
  </>;
}
function RepPreferences({teams,products,specialtyOptions=[],initialTeam='',initialMode='TEAM',initialSpecialties=[],initialProductIds=[],isRep=true}:Any){
  const [teamId,setTeamId]=useState(initialTeam||''),[mode,setMode]=useState(initialMode||'TEAM');
  return <>
    <label className="field">الفريق<select name="teamId" value={teamId} onChange={e=>setTeamId(e.target.value)}>
      <option value="">بدون فريق</option>
      {(teams||[]).map((t:Any)=><option key={t.id} value={t.id}>{t.name}</option>)}
    </select></label>
    {isRep&&<>
      <label className="field">وضع اختصاصات المندوب
        <select name="specialtyMode" value={mode} onChange={e=>setMode(e.target.value)}>
          <option value="TEAM">اختصاصات الفريق (TEAM)</option>
          <option value="CUSTOM">اختصاصات مخصصة (CUSTOM)</option>
        </select>
      </label>
      {mode==='CUSTOM'&&<SpecialtyMultiPicker name="customSpecialties"
        label="اختصاصات المندوب المخصصة" options={specialtyOptions}
        initial={initialSpecialties}/>} 
      {!teamId&&<>
        <label className="field">منتجات المندوب بدون فريق</label>
        <div className="check-grid">{(products||[]).filter((item:Any)=>item.active).map((item:Any)=>
          <label key={item.id} className="check-item">
            <input name="customProductIds" type="checkbox" value={item.id}
              defaultChecked={(initialProductIds||[]).includes(item.id)}/>{item.name}
          </label>)}</div>
      </>}

    </>}
  </>;
}
const customSpecValues=(fd:FormData)=>selectedSpecialties(fd,'customSpecialties');

export {Teams,RepPreferences,customSpecValues};
