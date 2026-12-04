import React from 'react';

// Sales is an isolated workspace; load it only on a sales route.
const LazyCompanySalesPage=React.lazy(()=>import('../CompanySalesPage'));
function CompanySalesPage(props:React.ComponentProps<typeof LazyCompanySalesPage>){
  return <React.Suspense fallback={<div className="loading" role="status">جارٍ تحميل المبيعات...</div>}>
    <LazyCompanySalesPage {...props}/>
  </React.Suspense>;
}

export {CompanySalesPage};
