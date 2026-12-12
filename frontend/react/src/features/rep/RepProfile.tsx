import type {Any} from '../../lib/legacyTypes';
import {useData} from '../../lib/dataHooks';
import {RepAccountHeader} from './RepAccountHeader';

function RepProfile({user,navigate,onLogout,refresh}:Any){
  const {data:plan}=useData('/rep-plan',refresh);
  const actions=[
    {id:'visits',title:'سجل الزيارات',caption:'الجولات والزيارات المسجلة'},
    {id:'reports',query:{view:'history'},title:'سجل التقارير',
      caption:'المحفوظة والمرسلة إلى المدير'},
    {id:'new-leave',title:'الإجازات',caption:'طلب جديد ومتابعة الطلبات'},
    {id:'rep-settings',title:'الإعدادات',caption:'الإشعارات واللغة'}
  ];
  return <div className="rep-home rep-profile-page rep-legacy-account-page">
    <RepAccountHeader title="حسابي" onBack={()=>navigate('dashboard')}
      backLabel="الرجوع إلى الرئيسية"/>
    <div className="rep-legacy-list-card rep-legacy-account-identity">
      <strong>{user.name}</strong>
      <small>مندوب طبي{user.teamId?' • '+(plan?.teamName||'فريق غير محدد'):''}</small>
    </div>
    <div className="rep-legacy-profile-links">
      {actions.map(item=><button type="button" key={item.id}
        className="rep-legacy-profile-link"
        onClick={()=>navigate(item.id,item.query)}>
        <span><strong>{item.title}</strong><small>{item.caption}</small></span>
        <span className="rep-legacy-profile-arrow" aria-hidden="true">←</span>
      </button>)}
    </div>
    <button type="button" className="btn outline rep-legacy-account-logout"
      onClick={onLogout}>تسجيل الخروج</button>
  </div>;
}

export {RepProfile};
