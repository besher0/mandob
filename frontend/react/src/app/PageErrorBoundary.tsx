import {Component} from 'react';
import type {ReactNode} from 'react';

// Route modules can fail to load when a connection drops or an old tab
// refers to a chunk removed by a deployment. Keep the shell usable.
// Never reload automatically or retry a mutation after an unknown outcome.
export class PageErrorBoundary extends Component<{children:ReactNode},{failed:boolean}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    if(!this.state.failed)return this.props.children;
    return <section className="section" dir="rtl">
      <div className="notice error" role="alert">
        <h2>تعذر تحميل الصفحة</h2>
        <p>تحقق من اتصال الإنترنت. إذا تم تحديث الموقع، أعد تحميل الصفحة للوصول إلى النسخة الجديدة.</p>
        <p>إذا كنت تحفظ بيانات، تحقق من نتيجة العملية قبل المحاولة مرة أخرى. قد تفقد التعديلات غير المحفوظة عند إعادة التحميل.</p>
      </div>
      <button className="btn primary" type="button" onClick={()=>window.location.reload()}>
        إعادة تحميل الصفحة
      </button>
    </section>;
  }
}
