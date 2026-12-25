

const menus:Record<string,Array<[string,string]>>={
  SUPER_ADMIN:[['companies','الشركات']],
  PRODUCT_MANAGER:[['dashboard','إرسال الملاحظات'],['inbox','ملاحظات المندوبين']],
  SALES_MANAGER:[['visits','زياراتي'],['sales','المبيعات']],
  COMPANY_ADMIN:[['dashboard','الرئيسية'],['governorates','المحافظات'],['teams','الفرق'],['users','المندوبين'],['areas','المناطق'],
    ['doctors','الأطباء'],['pharmacies','الصيدليات'],['hospitals','المشافي'],
    ['coverage','التغطية'],['sales','المبيعات'],['cycles','السايكل'],
    ['settings','الإعدادات'],['access','الأدوار والموظفون'],['products','الأصناف والعينات'],
    ['visits','الجولات'],['reports','التقارير'],['leaves','طلبات الإجازة'],['frequency','التحليلات'],
    ['area-coverage','تغطية المناطق']],
  TEAM_MANAGER:[['dashboard','لوحة التحكم'],['users','المندوبين'],['teams','الفرق'],
    ['doctors','الأطباء'],['pharmacies','الصيدليات'],['hospitals','المشافي'],['areas','المناطق'],
    ['visits','الجولات'],['reports','التقارير'],['leaves','طلبات الإجازة'],
    ['frequency','التحليلات'],['products','الأصناف والعينات'],
    ['area-coverage','تغطية المناطق']],
  REP:[['dashboard','الرئيسية'],['analytics','التحليل'],['analysis-detail','تفاصيل التحليل'],
    ['reports','التقارير'],['profile','حسابي'],['doctors','الأطباء'],['pharmacies','الصيدليات'],
    ['hospitals','المشافي'],['areas','المناطق'],['plan-products','الخطة والأصناف'],
    ['rep-settings','الإعدادات'],
    ['new-visit','إنهاء جولة'],['visits','جولاتي'],['new-leave','طلب إجازة'],
    ['leaves','إجازاتي'],['frequency','إنجاز الزيارات'],
    ['area-coverage','تغطية المناطق']]
};

export {menus};
