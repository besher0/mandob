import type {Any} from '../../lib/legacyTypes';
import {RepAccountHeader} from './RepAccountHeader';

function RepAccountSettings({user,navigate}:Any){
  return <div className="rep-home rep-legacy-account-settings">
    <RepAccountHeader title="الإعدادات" onBack={()=>navigate('profile')}
      backLabel="الرجوع إلى حسابي"/>
    <div className="rep-legacy-list-card">
      <strong>معلومات الحساب</strong>
      <div className="rep-legacy-setting-row"><span>اسم المندوب</span><strong>{user.name}</strong></div>
      <div className="rep-legacy-setting-row"><span>اسم المستخدم</span><strong>{user.username}</strong></div>
    </div>
    <div className="rep-legacy-list-card">
      <strong>تفضيلات الواجهة</strong>
      <div className="rep-legacy-setting-row"><span>اللغة</span><strong>العربية</strong></div>
      
    </div>
  </div>;
}

export {RepAccountSettings};
