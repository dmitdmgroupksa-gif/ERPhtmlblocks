/* CEO Command Centre · v3 — Frappe Custom HTML Block (Script field).
   Decision & escalation centre: what needs the CEO, who owns it, and what happens next.
   Data: one Server Script API, `ceo_command_center_api` (bootstrap / overview / department / actions / drilldown / approvals / approval_detail).
   Decisions in the Approvals tab go through Frappe's native workflow call; every other view is read-only.
   Speed: last results are kept per viewer in localStorage (same day, 12 h) and shown at once while fresh data loads;
   bootstrap and the first view load in parallel; Approvals is prefetched after the overview; tabs prefetch on hover/touch;
   "View all" fetches 100 rows per server call and pages locally. Previous version: legacy/dashboard.v1.* and git history. */
(function () {
  'use strict';
  const root = typeof root_element !== 'undefined' ? root_element : document;
  const host = root.querySelector('#ceo-command-center');
  if (!host) return;
  if (host._ccDispose) host._ccDispose();
  const controller = new AbortController();
  let disposed = false, gen = 0, queueGen = 0, searchTimer;
  host._ccDispose = () => { disposed = true; gen++; clearTimeout(searchTimer); controller.abort(); };
  /* Keys typed in a field stop here: past the shadow root Frappe sees the block, not the field, and its global
     shortcuts would send the keystrokes to the ERP search bar (same guard as the DM kit). */
  ['keydown', 'keypress', 'keyup'].forEach(type => host.addEventListener(type, ev => { const n = ev.composedPath ? ev.composedPath()[0] : ev.target; if (n && (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || n.isContentEditable)) ev.stopPropagation(); }));

  const API = 'ceo_command_center_api';
 const STORE = 'cc-v2-state', CACHE = 'cc-v10-cache';
  const DEPTS = [['sales', 'Sales'], ['procurement', 'Procurement'], ['finance', 'Finance'], ['people', 'People & Admin'], ['projects', 'Projects'], ['operations', 'Operations'],
    ['manufacturing', 'Manufacturing'], ['it', 'IT & Assets'], ['legal', 'Legal & Compliance'], ['dmcc', 'DMCC']];   // same as the API's DEPTS; replaced by bootstrap
  const DEPT_TEXT = {
    sales: 'Leads, DMS projects, quotations and sales orders that need follow-up. Performance uses invoiced and booked sales in the selected period.',
    procurement: 'Purchase requests, purchase orders, shipments and customs clearance. Old backlog is bundled separately from newly overdue demand.',
    finance: 'Receivables, credit-limit breaches, supplier payables, SOA and collection-list exceptions. Amounts stay in their own currency.',
    people: 'HR and admin approvals, leave returns, re-entry visas, facility rent and facility licences.',
    projects: 'Technical submittals, DMS contact requests and project tasks with a verified due date.',
    operations: 'Vehicle issues, maintenance, vehicle documents and delivery trips. Fleet rules match the Fleet dashboard.',
    manufacturing: 'Work orders, factory job orders, daily production reporting and monthly targets.',
    it: 'IT help-desk requests, subscription renewals, asset requests and repairs.',
    legal: 'Taradhi sessions and payments, legal cases, company registrations and document control.',
    dmcc: 'External DMCC business. Shown separately and never added to native ERP totals.'
  };
  const GROUPS = [['decision', 'Workflow actions'], ['escalation', 'Escalations'], ['followup', 'Department follow-up'], ['verification', 'Data verification']];
  const CEO_GROUPS = GROUPS.slice(0, 2);   // the CEO panel lists only the CEO's decisions and critical escalations
  const SEV = { critical: 'Critical', overdue: 'Overdue', due_soon: 'Due soon', pending: 'Pending', verify: 'Needs verification' };
  /* Sources whose rows can reach the CEO panel; older payloads have no flag and all count. */
  const ceoSrc = s => s.ceo !== 0, srcDown = s => ceoSrc(s) && ['restricted', 'unavailable', 'not_configured'].includes(s.state);
  const STATE_TEXT = { complete: 'Complete', partial: 'Data incomplete', restricted: 'Permission restricted', not_configured: 'Not configured', unavailable: 'Source unavailable', configured: 'Configured', external: 'External' };
  const ICONS = {
    refresh: '<path d="M20 11a8 8 0 1 0-2.34 5.66"/><path d="M20 4v7h-7"/>', open: '<path d="M14 4h6v6M20 4l-9 9M19 14v5H5V5h5"/>', prev: '<path d="m15 6-6 6 6 6"/>', next: '<path d="m9 6 6 6-6 6"/>',
    check: '<path d="m5 12 5 5L20 7"/>', filter: '<path d="M4 5h16l-6.2 7.6V19l-3.6 1.6v-8z"/>', cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
    down: '<path d="m6 9 6 6 6-6"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'
  };
  const icon = (k, cls) => '<svg class="cc-ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONS[k] || '') + '</svg>';

  /* ───────── Arabic UI text (ERP data is shown as recorded) ───────── */
  const AR = {
    'companies': 'شركات', 'Other': 'أخرى', 'by month': 'شهريًا', 'Company currency': 'عملة الشركة', 'Value': 'القيمة', 'Receivables outstanding': 'الذمم القائمة', 'Overdue receivables': 'الذمم المتأخرة', 'Customer receipts in period': 'تحصيلات العملاء في الفترة', 'Cash & bank': 'النقد والبنوك', 'Invoiced': 'المفوتر', 'Booked orders': 'الأوامر المسجلة', 'Open purchase commitments': 'التزامات الشراء المفتوحة', 'Receipts in period': 'الاستلامات في الفترة',
    'Quoted value': 'قيمة العروض', 'Order value': 'قيمة الأوامر', 'PO value': 'قيمة أوامر الشراء', 'Received value': 'قيمة المستلم', 'Invoiced value': 'قيمة الفواتير', 'Supplier billing': 'فواتير الموردين', 'Revenue billed': 'الإيرادات المفوترة',
    'Sales orders booked': 'أوامر البيع المسجلة', 'Purchase orders placed': 'أوامر الشراء الصادرة', 'Goods received': 'البضائع المستلمة', 'Customer invoices': 'فواتير العملاء', 'Supplier invoices': 'فواتير الموردين', 'Leave applications': 'طلبات الإجازة', 'Work orders': 'أوامر العمل', 'Factory job orders': 'أوامر عمل المصنع', 'IT help-desk requests': 'طلبات الدعم الفني', 'DMCC invoices': 'فواتير DMCC', 'DMCC quotations': 'عروض DMCC', 'DMCC projects': 'مشاريع DMCC',
    'Nothing was recorded in this source for the selected scope.': 'لم يُسجَّل شيء في هذا المصدر ضمن النطاق المحدد.', 'External DMCC · current snapshot · all external companies. ERP filters do not apply and nothing is added to ERP totals.': 'DMCC خارجي · الوضع الحالي · كل الشركات الخارجية. لا تنطبق مرشحات النظام ولا يُضاف شيء إلى إجماليات النظام.',
    'Records': 'سجلات', 'Records by month': 'السجلات حسب الشهر', 'Peak': 'الأعلى', 'Current snapshot': 'الوضع الحالي', 'Current records': 'السجلات الحالية', 'Records in period': 'سجلات الفترة', 'All permitted records': 'كل السجلات المسموحة', 'No records in this period': 'لا توجد سجلات في هذه الفترة',
    'Quotation pipeline': 'مسار عروض الأسعار', 'Order fulfilment': 'تنفيذ أوامر البيع', 'Purchasing pipeline': 'مسار المشتريات', 'Goods receipts': 'استلام البضائع', 'Customer invoicing': 'فواتير العملاء', 'Supplier invoicing': 'فواتير الموردين', 'Workforce': 'القوى العاملة', 'Vacation requests': 'طلبات الإجازة', 'Technical submittals': 'التقديمات الفنية', 'Project tasks': 'مهام المشاريع', 'Delivery trips': 'رحلات التسليم', 'Fleet availability': 'حالة الأسطول', 'Production orders': 'أوامر الإنتاج', 'Factory jobs': 'أعمال المصانع', 'IT service requests': 'طلبات خدمات التقنية', 'Asset requests': 'طلبات الأصول', 'Legal cases': 'القضايا القانونية', 'Controlled documents': 'الوثائق المراقبة',
    'Workflow actions': 'إجراءات سير العمل',
    'CEO Command Centre': 'مركز قيادة الرئيس التنفيذي', 'Refresh data': 'تحديث البيانات', 'Loading…': 'جارٍ التحميل…', 'Updating…': 'جارٍ التحديث…',
    'Overview': 'نظرة عامة', 'Sales': 'المبيعات', 'Procurement': 'المشتريات', 'Finance': 'المالية', 'People & Admin': 'الموارد البشرية والإدارة', 'Projects': 'المشاريع',
    'Operations': 'العمليات', 'Manufacturing': 'التصنيع', 'IT & Assets': 'تقنية المعلومات والأصول', 'Legal & Compliance': 'الشؤون القانونية والامتثال', 'DMCC': 'DMCC',
    'Company': 'الشركة', 'All permitted companies': 'كل الشركات المسموح بها', 'Action due window': 'نافذة الاستحقاق', 'days': 'أيام', 'Apply': 'تطبيق', 'Clear all': 'مسح الكل',
    'Search actions': 'بحث في الإجراءات', 'My decisions': 'قراراتي', 'Waiting for the CEO': 'بانتظار الرئيس التنفيذي', 'Escalations': 'التصعيدات', 'Department follow-up': 'متابعة الإدارات', 'Data verification': 'التحقق من البيانات',
    'Critical issues': 'مشكلات حرجة', 'Overdue': 'متأخر', 'Due within': 'مستحق خلال', 'Unowned': 'بلا مسؤول', 'Owner': 'المسؤول', 'Unassigned': 'غير مسند',
    'Action queue': 'قائمة الإجراءات', 'Departments': 'الإدارات', 'Department': 'الإدارة', 'Decisions': 'قرارات', 'Critical': 'حرج', 'Follow-up': 'متابعة', 'Oldest due': 'أقدم استحقاق',
    'Upcoming commitments': 'الالتزامات القادمة', 'Company pulse': 'نبض الشركة', 'Source health': 'سلامة المصادر', 'Actions': 'الإجراءات', 'Performance': 'الأداء', 'Upcoming': 'القادم',
    'Data checks': 'فحوصات البيانات', 'View all': 'عرض الكل', 'Top items': 'أهم العناصر', 'Previous': 'السابق', 'Next': 'التالي', 'Open record': 'فتح السجل', 'Open filtered list': 'فتح القائمة المصفاة',
    'Open department dashboard': 'فتح لوحة الإدارة', 'Close': 'إغلاق', 'Reason': 'السبب', 'Status': 'الحالة', 'Due': 'الاستحقاق', 'Amount': 'المبلغ', 'Source': 'المصدر', 'Record': 'السجل',
    'Assigned in ERP': 'مسند في النظام', 'Open ToDos': 'مهام مفتوحة', 'Created by': 'أنشأه', 'Last change': 'آخر تعديل', 'Related records': 'سجلات مرتبطة', 'No matching actions': 'لا توجد إجراءات مطابقة',
    'Read-only': 'للقراءة فقط', 'Severity': 'الخطورة', 'All severities': 'كل الدرجات', 'Owner filter': 'تصفية المسؤول', 'Anyone': 'الكل', 'Unowned only': 'بلا مسؤول فقط', 'Has owner': 'له مسؤول',
    'Pending': 'قيد الانتظار', 'Due soon': 'قريب الاستحقاق', 'Needs verification': 'يحتاج تحقق', 'Complete': 'مكتمل', 'Data incomplete': 'بيانات غير مكتملة', 'Permission restricted': 'صلاحية مقيدة',
    'Not configured': 'غير مهيأ', 'Source unavailable': 'المصدر غير متاح', 'currency not recorded': 'العملة غير مسجلة', 'items': 'عناصر', 'overdue': 'متأخر', 'Retry': 'إعادة المحاولة', 'Decision': 'قرار',
    'old': 'عمر السجل', 'Showing': 'عرض', 'of': 'من', 'All': 'الكل', 'sources': 'مصادر', 'need attention': 'تحتاج انتباه', 'Updated': 'آخر تحديث', 'Saved': 'محفوظ',
    'Nothing in this view needs attention for the selected scope.': 'لا شيء في هذا العرض يحتاج انتباهًا ضمن النطاق المحدد.',
    'Approvals': 'الموافقات', 'Waiting for your decision': 'بانتظار قرارك', 'documents': 'مستندات', 'document': 'مستند', 'Value awaiting': 'القيمة المعلقة', 'Oldest waiting': 'أقدم انتظار',
    'Urgent': 'عاجل', 'High priority': 'أولوية عالية', 'Routine': 'روتيني', 'Stale': 'متقادم', 'Normal': 'عادي', 'High': 'عالي',
    'Deadline ≤ 3 days, in progress or high value': 'موعد خلال 3 أيام أو قيد التنفيذ أو قيمة عالية', 'Deadline ≤ 14 days or significant value': 'موعد خلال 14 يومًا أو قيمة كبيرة',
    'Small requests, safe to approve in bulk': 'طلبات صغيرة يمكن اعتمادها دفعة واحدة', 'Dates already passed': 'تواريخ انقضت',
    'Urgent — decide today': 'عاجل — قرر اليوم', 'Stale — overtaken by events': 'متقادم — تجاوزته الأحداث', 'Sort': 'الترتيب', 'Priority': 'الأولوية', 'Nearest deadline': 'أقرب موعد',
    'Longest waiting': 'الأطول انتظارًا', 'Highest value': 'الأعلى قيمة', 'Document type': 'نوع المستند', 'Show everything': 'عرض الكل', 'Search approvals': 'بحث في الموافقات',
    'Some approval sources could not be read:': 'تعذرت قراءة بعض مصادر الموافقات:', 'Nothing is waiting for your decision': 'لا يوجد ما ينتظر قرارك', 'No matching approvals': 'لا توجد موافقات مطابقة',
    'Select routine': 'تحديد الروتيني', 'selected': 'محدد', 'Approve selected': 'اعتماد المحدد', 'Select for bulk approval': 'تحديد للاعتماد الجماعي',
    'Waiting': 'الانتظار', 'Approve': 'اعتماد', 'Reject': 'رفض', 'Hold': 'تعليق', 'Resume': 'استئناف', 'Final APPROVAL': 'الاعتماد النهائي', 'Details': 'التفاصيل',
    'A rule in the ERP decides the final check.': 'قاعدة في النظام تحدد التحقق النهائي.', 'Open attachment': 'فتح المرفق', 'Recent comments': 'آخر التعليقات', 'Open full form': 'فتح النموذج كاملًا',
    'and': 'و', 'more': 'أخرى', 'completed': 'مكتمل', 'failed': 'فشل', 'Reason for rejection (required, added as a comment)': 'سبب الرفض (مطلوب، يُضاف كتعليق)',
    'Comment (optional, added to the document)': 'تعليق (اختياري، يُضاف إلى المستند)', 'Working…': 'جارٍ التنفيذ…', 'Done': 'تم', 'Cancel': 'إلغاء',
    'Applied through the ERP workflow with your own permissions, exactly like the button on the form. It is recorded in each document\'s history.': 'يُطبَّق عبر سير العمل في النظام بصلاحياتك، تمامًا مثل الزر في النموذج، ويُسجَّل في سجل كل مستند.',
    'Please give a reason for rejecting.': 'يرجى ذكر سبب الرفض.', 'decision applied': 'قرار طُبق', 'Decision applied, but the comment could not be saved:': 'طُبق القرار لكن تعذر حفظ التعليق:',
    'decisions applied': 'قرارات طُبقت', 'Checking the latest status…': 'جارٍ التحقق من آخر حالة…',
    'Credit note request': 'طلب إشعار دائن', 'Loan application': 'طلب قرض', 'Quotation': 'عرض سعر', 'Sales order': 'أمر بيع', 'Leave': 'إجازة', 'Travel request': 'طلب سفر', 'Resignation': 'استقالة',
    'Contract renewal (Qiwa)': 'تجديد عقد (قوى)', 'Training': 'تدريب', 'General request': 'طلب عام', 'Letter': 'خطاب', 'Official memo': 'مذكرة رسمية', 'Event': 'فعالية',
    'Money & credit': 'المال والائتمان', 'Sales & pricing': 'المبيعات والتسعير', 'People & HR': 'الموظفون والموارد البشرية', 'Requests & admin': 'الطلبات والإدارة', 'Other approvals': 'موافقات أخرى',
    'Material rejected': 'رفض المواد', 'Invoicing error': 'خطأ في الفوترة', 'Discount error': 'خطأ في الخصم', 'Other reason': 'سبب آخر', 'Salesman error': 'خطأ المندوب',
    'Leave starts': 'تبدأ الإجازة', 'Last working day': 'آخر يوم عمل', 'Contract ends': 'ينتهي العقد', 'Training date': 'تاريخ التدريب', 'Event date': 'تاريخ الفعالية', 'Delivery due': 'موعد التسليم',
    'Performance period': 'فترة الأداء', 'Today': 'اليوم', 'Yesterday': 'أمس', 'This week': 'هذا الأسبوع', 'Last week': 'الأسبوع الماضي', 'This month': 'هذا الشهر', 'Last month': 'الشهر الماضي',
    'This quarter': 'هذا الربع', 'Year to date': 'السنة حتى اليوم', 'Custom range': 'نطاق مخصص', 'Select a start date': 'اختر تاريخ البداية', 'Select an end date': 'اختر تاريخ النهاية',
    'Previous month': 'الشهر السابق', 'Next month': 'الشهر التالي', 'The performance period is limited to 400 days.': 'فترة الأداء محدودة بـ 400 يوم.', 'Filters': 'المرشحات',
    'decisions': 'قرارات', 'Go to approvals': 'الانتقال إلى الموافقات', 'Remove filter': 'إزالة المرشح', 'Due window': 'نافذة الاستحقاق', 'Sections': 'الأقسام',
    'Permitted workflow actions for you': 'إجراءات سير عمل مسموحة لك', 'Safety, compliance or exposure flags': 'مؤشرات سلامة أو امتثال أو تعرض', 'Past a recorded due date': 'تجاوزت تاريخ استحقاق مسجل',
    'Escalations and follow-ups with no owner': 'تصعيدات ومتابعات بلا مسؤول', 'dated commitments': 'التزامات مؤرخة', 'urgent': 'عاجل', 'Oldest': 'الأقدم', 'Most in': 'الأكثر في',
    'These counts can overlap and should not be added together.': 'قد تتداخل هذه الأعداد ولا يجب جمعها.', 'Show all': 'عرض الكل', 'Show fewer': 'عرض أقل',
    'Actions cover all open work; the period applies to performance only.': 'الإجراءات تشمل كل العمل المفتوح؛ والفترة تخص الأداء فقط.',
    'Showing saved data while the latest loads.': 'تُعرض بيانات محفوظة أثناء تحميل الأحدث.', 'Could not refresh:': 'تعذر التحديث:', 'source unavailable': 'مصدر غير متاح', 'sources unavailable': 'مصادر غير متاحة',
    'Decisions are applied through the ERP workflow with your own permissions, exactly like the button on each form, and are recorded in the document history. Priority rules: urgent = deadline within 3 days, in progress or value ≥ 50,000; high = deadline within 14 days or value ≥ 10,000; routine = requests under 1,000; stale = dates already passed.': 'تُطبَّق القرارات عبر سير العمل في النظام بصلاحياتك، مثل زر كل نموذج، وتُسجَّل في سجل المستند. قواعد الأولوية: عاجل = موعد خلال 3 أيام أو قيد التنفيذ أو قيمة ≥ 50,000؛ عالي = موعد خلال 14 يومًا أو قيمة ≥ 10,000؛ روتيني = طلبات أقل من 1,000؛ متقادم = تواريخ انقضت.'
  };
  const S = {
    lang: 'en', tab: 'overview', sub: 'actions', company: '', window: 7, period: 'month', from: '', to: '', q: '', group: '', severity: '', owner: '', page: 0, queueAll: false, upAll: false,
    boot: null, overview: null, appr: null, dept: {}, busy: false, error: '', refreshError: '', notices: [], drawer: null, drill: {}, allRows: null
  };
  const UI = { pop: null, fd: null, fs: '', cal: null };   // open popover, filter draft, company search, calendar draft
  Object.assign(AR, {"Management Insights": "رؤى الإدارة", "Reports": "التقارير", "As of": "حتى", "the end of the selected period": "نهاية الفترة المحددة", "Sales year to date": "المبيعات منذ بداية السنة", "vs last year": "مقابل العام الماضي", "target to date": "الهدف حتى تاريخه", "Collected": "المحصّل", "Year to date": "منذ بداية السنة", "Receivables outstanding": "الذمم المدينة القائمة", "invoices": "فاتورة", "Cash & bank": "النقد والبنوك", "Bank": "البنك", "Cash": "النقد", "Stock value": "قيمة المخزون", "Purchased": "المشتريات", "to bill": "للفوترة", "Sales by month": "المبيعات حسب الشهر", "vs": "مقابل", "Month": "الشهر", "Change": "التغير", "same period": "الفترة نفسها", "Company target": "هدف الشركة", "Locations: achieved vs target": "المواقع: المحقق مقابل الهدف", "Location": "الموقع", "Monthly target": "الهدف الشهري", "Month %": "نسبة الشهر", "Previous month": "الشهر السابق", "YTD %": "نسبة السنة", "Sales orders": "أوامر البيع", "New orders": "أوامر جديدة", "Fully invoiced": "مفوترة بالكامل", "Pending billing": "بانتظار الفوترة", "Closed": "مغلقة", "Payments": "المدفوعات", "Paid out": "المدفوع", "Suppliers": "الموردون", "Employees": "الموظفون", "payments": "دفعة", "Petty cash": "العهدة النقدية", "cash accounts, credits": "حسابات النقد، الدائن", "Cash & bank accounts": "حسابات النقد والبنوك", "Account": "الحساب", "Opening": "الافتتاحي", "In": "وارد", "Out": "صادر", "Closing": "الختامي", "Management reports": "تقارير الإدارة", "Sales, targets & collections": "المبيعات والأهداف والتحصيل", "Form / list": "نموذج / قائمة", "Chart dashboard": "لوحة رسوم", "Report": "تقرير", "Jan": "يناير", "Feb": "فبراير", "Mar": "مارس", "Apr": "أبريل", "May": "مايو", "Jun": "يونيو", "Jul": "يوليو", "Aug": "أغسطس", "Sep": "سبتمبر", "Oct": "أكتوبر", "Nov": "نوفمبر", "Dec": "ديسمبر"});
  Object.assign(AR, { 'Preview unavailable': 'المعاينة غير متاحة', 'expired': 'منتهية', 'in the next 6 months': 'خلال الأشهر الستة القادمة', 'total': 'الإجمالي', 'of target': 'من المستهدف',
    'Report previews could not be loaded:': 'تعذر تحميل معاينات التقارير:', 'Previews as of': 'المعاينات حتى', 'Not due': 'غير مستحق', 'Other': 'أخرى', 'Expired': 'منتهية',
    'Sales per month, last 12 months (before VAT)': 'المبيعات شهريًا، آخر 12 شهرًا (قبل الضريبة)', 'Sales per month against the company target (250M a year)': 'المبيعات شهريًا مقابل مستهدف الشركة (250 مليون سنويًا)',
    'Sales per week, last 12 weeks (before VAT)': 'المبيعات أسبوعيًا، آخر 12 أسبوعًا (قبل الضريبة)', 'Invoices submitted per week, last 12 weeks': 'الفواتير المعتمدة أسبوعيًا، آخر 12 أسبوعًا',
    'Customer receipts per week, last 12 weeks (VAT included)': 'تحصيلات العملاء أسبوعيًا، آخر 12 أسبوعًا (شاملة الضريبة)', 'Customer receipts per month, last 12 months (VAT included)': 'تحصيلات العملاء شهريًا، آخر 12 شهرًا (شاملة الضريبة)',
    'Purchase orders placed per month, last 12 months (before VAT)': 'أوامر الشراء شهريًا، آخر 12 شهرًا (قبل الضريبة)', 'Purchase requests raised per week, last 12 weeks': 'طلبات الشراء أسبوعيًا، آخر 12 أسبوعًا',
    'Receivables by days past due date': 'الذمم المدينة حسب أيام التأخير', 'Sales this year by item department': 'مبيعات هذا العام حسب قسم الصنف', 'Sales this year by salesperson location': 'مبيعات هذا العام حسب موقع المندوب',
    'Commercial registrations: expired, then expiring per month': 'السجلات التجارية: المنتهية ثم المنتهية شهريًا', 'Facility contracts and licences: expired, then expiring per month': 'عقود وتراخيص المرافق: المنتهية ثم المنتهية شهريًا',
    'Approval requests raised per week, last 12 weeks': 'طلبات الموافقة أسبوعيًا، آخر 12 أسبوعًا', 'Submittal requests raised per week, last 12 weeks': 'طلبات التقديم أسبوعيًا، آخر 12 أسبوعًا',
    'Daily visit tasks recorded per week, last 12 weeks': 'مهام الزيارات المسجلة أسبوعيًا، آخر 12 أسبوعًا', 'Employees who checked in per day, last 14 days': 'الموظفون الذين سجلوا الحضور يوميًا، آخر 14 يومًا' });
  Object.assign(AR, { 'Deep dive': 'تحليل تفصيلي', 'Item departments': 'أقسام الأصناف', 'Quotations': 'عروض الأسعار', 'Sales orders': 'أوامر البيع', 'Order backlog': 'الطلبات المتأخرة', 'Quotation backlog': 'عروض الأسعار المعلقة',
    'Collections': 'التحصيلات', 'Receivables': 'الذمم المدينة', 'Supplier payables': 'مستحقات الموردين', 'Cash & 13-week outlook': 'النقد وتوقع 13 أسبوعًا', 'Collection plans': 'خطط التحصيل', 'Purchasing': 'المشتريات',
    'Taradhi cases': 'قضايا التراضي', 'Legal cases': 'القضايا القانونية', 'Net invoiced sales': 'صافي المبيعات المفوترة', 'Previous period': 'الفترة السابقة', 'Same dates last year': 'نفس التواريخ من العام الماضي',
    'Sales trend': 'اتجاه المبيعات', 'Select a row to drill down': 'اختر صفًا للتفصيل', 'All': 'الكل', 'Records': 'السجلات', 'by': 'حسب', 'Company': 'الشركة', 'Division': 'القسم', 'Location': 'الموقع', 'Salesperson': 'المندوب', 'Customer': 'العميل',
    'Customer receipts': 'تحصيلات العملاء', 'Unallocated': 'غير مخصص', 'Customer refunds': 'مبالغ مستردة للعملاء', 'Receivables outstanding': 'الذمم المستحقة', 'Overdue': 'متأخر', 'Credits': 'أرصدة دائنة',
    'Invoice balances by ageing': 'أرصدة الفواتير حسب العمر', 'Due-date ageing': 'الأعمار حسب تاريخ الاستحقاق', 'Largest supplier balances': 'أكبر أرصدة الموردين', 'Most overdue supplier invoices': 'أكثر فواتير الموردين تأخرًا',
    'Cash & bank balance': 'رصيد النقد والبنوك', 'Lowest projected balance (13 weeks)': 'أدنى رصيد متوقع (13 أسبوعًا)', '13-week invoice due-date scenario': 'سيناريو 13 أسبوعًا حسب استحقاق الفواتير',
    'Expected receipts': 'التحصيلات المتوقعة', 'Payments due': 'المدفوعات المستحقة', 'Projected balance': 'الرصيد المتوقع', 'Purchase orders placed': 'أوامر الشراء الصادرة', 'Waiting to be received': 'بانتظار الاستلام',
    'Overdue receipts': 'استلامات متأخرة', 'Waiting to be billed': 'بانتظار الفوترة', 'Purchasing trend': 'اتجاه المشتريات', 'Order value by supplier': 'قيمة الطلبات حسب المورد', 'Orders by purchaser': 'الطلبات حسب المشتري',
    'Overdue receipt follow-up': 'متابعة الاستلامات المتأخرة', 'Data quality': 'جودة البيانات', 'Sales orders booked': 'أوامر البيع المسجلة', 'Salesperson-wise order performance': 'أداء الطلبات حسب المندوب', 'Brand-wise order performance': 'أداء الطلبات حسب العلامة',
    'Sales order trend': 'اتجاه أوامر البيع', 'Quotation activity': 'نشاط عروض الأسعار', 'By workflow status': 'حسب حالة سير العمل', 'Order conversion of submitted quotations': 'تحويل عروض الأسعار المعتمدة إلى طلبات',
    'Sales by item department': 'المبيعات حسب قسم الصنف', 'Open order backlog': 'الطلبات المفتوحة', 'Open quotation backlog': 'عروض الأسعار المفتوحة', 'Latest plan per salesperson': 'أحدث خطة لكل مندوب',
    'Views from CEO Command Center v1, read from the same server scripts. Follows the period and company filters': 'عروض من مركز القيادة الإصدار الأول، من نفس سكربتات الخادم. تتبع فلاتر الفترة والشركة',
    'this view shows current balances as of today': 'يعرض هذا العرض الأرصدة الحالية حتى اليوم', 'No records in this scope.': 'لا توجد سجلات في هذا النطاق.', 'Next': 'التالي', 'Page': 'صفحة' });
  Object.assign(AR, { 'Financial Comments': 'تعليقات مالية', 'Financial comments': 'تعليقات مالية', 'Financial Comment': 'تعليق مالي', 'Profitability': 'الربحية', 'Growth': 'النمو', 'Cash & balance sheet': 'النقد والميزانية' });
  Object.assign(AR, { 'Signals': 'المؤشرات', 'Reports & Dashboards': 'التقارير ولوحات المعلومات', 'Predictive Alerts': 'تنبيهات استباقية', 'Recommendations': 'التوصيات', 'Real-time insights': 'رؤى لحظية',
    'Department reports': 'تقارير الأقسام', 'Executive dashboard': 'لوحة الإدارة التنفيذية', 'Report library': 'مكتبة التقارير', 'Risks': 'المخاطر', 'Opportunities': 'الفرص', 'Anomalies': 'الحالات الشاذة',
    'Action suggestions': 'إجراءات مقترحة', 'Process improvements': 'تحسين الإجراءات', 'Cost optimisation': 'تحسين التكاليف', 'Risk': 'مخاطرة', 'Opportunity': 'فرصة', 'Anomaly': 'حالة شاذة', 'Recommendation': 'توصية',
    'All departments': 'كل الأقسام', 'Show handled (30 days)': 'عرض المعالجة (30 يومًا)', 'Show open': 'عرض المفتوحة', 'Show more': 'عرض المزيد', 'Why': 'السبب', 'Suggested': 'المقترح', 'Who': 'المسؤول',
    'First seen': 'أول ظهور', 'Mark seen': 'تمت المشاهدة', 'Actioned': 'تم الإجراء', 'Dismiss': 'تجاهل', 'Reopen': 'إعادة فتح', 'Recalculate now': 'إعادة الحساب الآن', 'Recalculating…': 'جارٍ إعادة الحساب…',
    'recalculated every 15 minutes': 'يعاد الحساب كل 15 دقيقة', 'rules could not run': 'قواعد تعذر تشغيلها', 'New signals': 'مؤشرات جديدة', 'Signal type': 'نوع المؤشر',
    'Rule-based, no AI: each signal shows the rule and the numbers behind it. Calculated at': 'قائمة على قواعد، دون ذكاء اصطناعي: كل مؤشر يعرض القاعدة والأرقام. حُسبت في',
    'No open signals for this filter': 'لا توجد مؤشرات مفتوحة لهذا الفلتر', 'Nothing handled in the last 30 days': 'لا شيء معالج خلال آخر 30 يومًا', 'Score: urgency or value, 0–100': 'الدرجة: الإلحاح أو القيمة، 0–100',
    'Could not update:': 'تعذر التحديث:', 'Could not recalculate:': 'تعذرت إعادة الحساب:', 'Open': 'فتح' });
  const t = s => (S.lang === 'ar' && AR[s]) || s;
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const today = () => frappe.datetime.get_today();
  const loc = () => (S.lang === 'ar' ? 'ar-SA-u-nu-latn-ca-gregory' : 'en-GB');
  const n0 = v => (v == null || isNaN(v) ? '—' : Number(v).toLocaleString(loc(), { maximumFractionDigits: 0 }));
  const pct = v => (v == null || isNaN(v) ? '—' : Number(v).toLocaleString(loc(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
  function money(v, cur, compact) {
    if (v == null || v === '' || isNaN(v)) return '<span class="muted">—</span>';
    const a = Math.abs(Number(v));
    const s = compact && a >= 1e6 ? (Number(v) / 1e6).toLocaleString(loc(), { maximumFractionDigits: 2 }) + 'M' : compact && a >= 1e4 ? (Number(v) / 1e3).toLocaleString(loc(), { maximumFractionDigits: 1 }) + 'K'
      : Number(v).toLocaleString(loc(), { minimumFractionDigits: a >= 1000 ? 0 : 2, maximumFractionDigits: a >= 1000 ? 0 : 2 });
    return cur ? '<bdi class="ltr">' + esc(cur) + ' ' + s + '</bdi>' : '<bdi class="ltr">' + s + '</bdi> <small class="muted">· ' + t('currency not recorded') + '</small>';
  }
  /* dates are ISO strings (site day from frappe.datetime) handled as UTC calendar days */
  const ms = d => Date.parse(d + 'T00:00:00Z'), iso = m => new Date(m).toISOString().slice(0, 10), addDays = (d, n) => iso(ms(d) + n * 864e5), diff = (a, b) => Math.round((ms(b) - ms(a)) / 864e5);
  const monthStart = d => d.slice(0, 8) + '01';
  const addMonths = (d, n) => { const x = new Date(ms(monthStart(d))); x.setUTCMonth(x.getUTCMonth() + n); return iso(x.getTime()); };
  const weekStart = d => addDays(d, -new Date(ms(d)).getUTCDay());   // Sunday-first (KSA working week)
  function fmtD(d, yr) { try { const o = { day: 'numeric', month: 'short', timeZone: 'UTC' }; if (yr) o.year = 'numeric'; return new Intl.DateTimeFormat(loc(), o).format(new Date(ms(d))); } catch (e) { return d; } }
  const rangeLabel = (a, b) => (!a || !b ? '' : a === b ? fmtD(a, 1) : fmtD(a, a.slice(0, 4) !== b.slice(0, 4)) + ' – ' + fmtD(b, 1));
  const fmtDate = d => (d ? '<bdi class="ltr">' + esc(fmtD(String(d).slice(0, 10), 1)) + '</bdi>' : '<span class="muted">—</span>');
  const daysTxt = n => (S.lang === 'ar' ? n0(n) + ' ' + t('days') : n0(n) + (Math.abs(n) === 1 ? ' day' : ' days'));
  const pill = (txt, cls) => '<span class="cc-pill ' + (cls || '') + '">' + esc(t(txt)) + '</span>';
  const depts = () => (S.boot?.departments || DEPTS.map(([key, label]) => ({ key, label, dashboards: [] })));
  const deptLabel = k => { if (k === 'overview') return t('Overview'); const d = depts().find(x => x.key === k); return t(d ? d.label : k); };

  /* performance period presets (end date never after today; the API caps a period at 400 days) */
  const PERIODS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['lastWeek', 'Last week'], ['month', 'This month'], ['lastMonth', 'Last month'], ['quarter', 'This quarter'], ['ytd', 'Year to date'], ['custom', 'Custom range']];
  const PGROUPS = [['today', 'yesterday'], ['week', 'lastWeek'], ['month', 'lastMonth'], ['quarter', 'ytd'], ['custom']];
  function periodRange(k) {
    const d = today(), ws = weekStart(d), lm = addMonths(d, -1), m = +d.slice(5, 7), qs = d.slice(0, 5) + String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0') + '-01';
    return { today: [d, d], yesterday: [addDays(d, -1), addDays(d, -1)], week: [ws, d], lastWeek: [addDays(ws, -7), addDays(ws, -1)], month: [monthStart(d), d],
      lastMonth: [lm, addDays(monthStart(d), -1)], quarter: [qs, d], ytd: [d.slice(0, 4) + '-01-01', d] }[k] || [S.from, S.to];
  }
  const periodName = k => t((PERIODS.find(p => p[0] === k) || [k, k])[1]);

  /* ───────── Persistence (per viewer convenience only) ───────── */
  function restore() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE) || '{}');
      if (v.lang === 'ar') S.lang = 'ar';
      ['tab', 'sub', 'company', 'window', 'period', 'from', 'to'].forEach(k => { if (v[k] != null) S[k] = v[k]; });
    } catch (e) { /* storage unavailable: defaults */ }
    /* deep link from the CEO Navigator: ?tab=signals | approvals | overview */
    try { const q = new URLSearchParams(location.search).get('tab'); if (['signals', 'approvals', 'overview'].includes(q)) S.tab = q; } catch (e) { /* no query */ }
  }
  function persist() { try { localStorage.setItem(STORE, JSON.stringify({ lang: S.lang, tab: S.tab, sub: S.sub, company: S.company, window: S.window, period: S.period, from: S.from, to: S.to })); } catch (e) { /* optional */ } }

  /* ───────── Saved results (stale-while-revalidate). Per viewer and scope, same site day, at most 12 h old. ───────── */
  const me = () => (frappe.session && frappe.session.user) || '';
  const key = () => [S.company, S.window, S.from, S.to].join('|');
  const ckey = (action, extra, scoped) => [CACHE, me(), action, scoped === false ? '' : key(), extra || ''].join('~');
  function cacheGet(k) {
    try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && v.day === today() && Date.now() - v.at < 432e5 ? v : null; } catch (e) { return null; }
  }
  function cachePut(k, d) {
    try {
      const s = JSON.stringify({ at: Date.now(), day: today(), d });
      if (s.length > 15e5) return;                                    // shortcut: very large department payloads are not saved
      const idx = (JSON.parse(localStorage.getItem(CACHE + '~idx') || '[]')).filter(x => x !== k).concat([k]);
      while (idx.length > 10) localStorage.removeItem(idx.shift());   // keep the 10 most recent views
      localStorage.setItem(k, s); localStorage.setItem(CACHE + '~idx', JSON.stringify(idx));
    } catch (e) { cacheDrop(); }                                       // quota: start again rather than fail
  }
  function cacheDrop(keepBoot) {
    try {
      const idx = JSON.parse(localStorage.getItem(CACHE + '~idx') || '[]'), keep = idx.filter(k => keepBoot && k.indexOf('~bootstrap~') > 0);
      idx.forEach(k => { if (keep.indexOf(k) < 0) localStorage.removeItem(k); }); localStorage.setItem(CACHE + '~idx', JSON.stringify(keep));
    } catch (e) { /* optional */ }
  }
  function cacheOthers() {   // never show another user's saved data on a shared browser
    try { const idx = JSON.parse(localStorage.getItem(CACHE + '~idx') || '[]'); if (idx.some(k => k.split('~')[1] !== me())) cacheDrop(); } catch (e) { /* optional */ }
  }

  /* ───────── API ───────── */
  /* Management Insights and Reports (CEO and Finance Manager): the tabs are shown to those roles, and ceo_management_insights checks the
     role again on the server. Reports is a static list of ERP reports; each report keeps its own ERP role permissions. */
  const isCEO = () => ((window.frappe && frappe.user_roles) || []).some(r => r === 'CEO' || r === 'Finance Manager');
  const EXTRA_TABS = () => (isCEO() ? [['insights', 'Management Insights'], ['fin', 'BS - P&L compare'], ['reports', 'Reports']] : []);
  const REPORT_LINKS = [["Management reports", "Report", "Monthly Sales Report - Individual"], ["Management reports", "Report", "Customer Payment History"], ["Management reports", "Report", "Brand wise Target"], ["Management reports", "DocType", "Weekly Sales Report"], ["Management reports", "DocType", "Sales person weekly collection - Invoice wise"], ["Management reports", "Report", "PO Analysis Report - SYSS"], ["Management reports", "Report", "Approvals Report"], ["Management reports", "Report", "CR Expiry Report"], ["Management reports", "Report", "Inventory Replenishment Report 2026"], ["Management reports", "Report", "Submittals Report"], ["Management reports", "Report", "Facility Rent Expiry Report"], ["Sales, targets & collections", "Dashboard", "Collection Analysis Dashboard"], ["Sales, targets & collections", "Report", "ERP Employees Activity Reports copy"], ["Sales, targets & collections", "Report", "Daily Visits Task Report"], ["Sales, targets & collections", "Report", "DM sales Reports All Locations % Wise"], ["Sales, targets & collections", "Report", "Salesperson Attendance Today"], ["Sales, targets & collections", "Dashboard", "Department Wise Revenue breakdown"], ["Sales, targets & collections", "Report", "Sales Report - Department wise"], ["Sales, targets & collections", "Report", "Sales Report - Department wise Dated"], ["Sales, targets & collections", "Report", "Sales Vs Target VS Collection Analysis Manual Date"], ["Sales, targets & collections", "Report", "DM Sales Report - Monthlyyy"], ["Sales, targets & collections", "Report", "DM - Outstanding - As Per Submitted Days and Payment Terms - Due Date"], ["Sales, targets & collections", "Report", "Sales Vs Target VS Collection Analysis"], ["Sales, targets & collections", "Report", "DM - Outstanding - As Per Submitted Days and Payment Terms - Posting Date"], ["Sales, targets & collections", "Report", "DM Sales Report - Month Wise"], ["Sales, targets & collections", "Report", "Weekly Collection Invoice Summary Report"]];
  /* Report card previews: one small series per card (server script ceo_report_sparks). The links still work if it fails. */
  const REPORT_SPARK = { 'Monthly Sales Report - Individual': 'sales_m', 'Customer Payment History': 'receipts_w', 'Brand wise Target': 'target_m', 'Weekly Sales Report': 'sales_w',
    'Sales person weekly collection - Invoice wise': 'receipts_w', 'PO Analysis Report - SYSS': 'po_m', 'Approvals Report': 'approvals_w', 'CR Expiry Report': 'cr_exp',
    'Inventory Replenishment Report 2026': 'mr_w', 'Submittals Report': 'submittals_w', 'Facility Rent Expiry Report': 'fac_exp', 'Collection Analysis Dashboard': 'receipts_m',
    'ERP Employees Activity Reports copy': 'si_w', 'Daily Visits Task Report': 'visits_w', 'DM sales Reports All Locations % Wise': 'loc_ytd', 'Salesperson Attendance Today': 'checkin_d',
    'Department Wise Revenue breakdown': 'dept_ytd', 'Sales Report - Department wise': 'dept_ytd', 'Sales Report - Department wise Dated': 'dept_ytd',
    'Sales Vs Target VS Collection Analysis Manual Date': 'target_m', 'Sales Vs Target VS Collection Analysis': 'target_m', 'DM Sales Report - Monthlyyy': 'sales_m',
    'DM - Outstanding - As Per Submitted Days and Payment Terms - Due Date': 'ar_age', 'DM - Outstanding - As Per Submitted Days and Payment Terms - Posting Date': 'ar_age',
    'DM Sales Report - Month Wise': 'sales_m', 'Weekly Collection Invoice Summary Report': 'receipts_w' };
  /* Every POST to ERP goes through here. Signing in again in another tab (or after the session expired) gives the browser a new
     session, and Frappe then refuses this page's old CSRF token with "Invalid Request" (CSRFTokenError). The current token is read
     from a fresh /app page and the request is sent once more; a signed-out browser gets a plain "reload" message instead. */
  async function freshCsrf() {
    let tok = '';
    try { const r = await fetch('/app', { credentials: 'same-origin', signal: controller.signal, headers: { Accept: 'text/html' } }); const m = /frappe\.csrf_token\s*=\s*["']([^"']+)["']/.exec(await r.text()); tok = m && m[1] !== 'None' ? m[1] : ''; }
    catch (e) { if (e && e.name === 'AbortError') throw e; }
    if (!tok) throw new Error(t('Your ERP session has changed. Reload the page and try again.'));
    frappe.csrf_token = tok;
  }
  async function erpPost(method, body) {
    const send = () => fetch('/api/method/' + method, { method: 'POST', body, credentials: 'same-origin', signal: controller.signal, headers: { 'X-Frappe-CSRF-Token': frappe.csrf_token, Accept: 'application/json' } });
    let res = await send();
    if (res.status === 400 || res.status === 403) {
      const j = await res.clone().json().catch(() => null);
      if (j && j.exc_type === 'CSRFTokenError') { await freshCsrf(); res = await send(); }
    }
    return res;
  }
  async function reportSparks() {
    try {
      const res = await erpPost('ceo_report_sparks');
      let j = null; try { j = await res.json(); } catch (e) { /* non-JSON */ }
      if (!res.ok || !j || !j.message) throw new Error('HTTP ' + res.status);
      return { links: REPORT_LINKS, sparks: j.message };
    } catch (e) { if (e && e.name === 'AbortError') throw e; return { links: REPORT_LINKS, sparks: null, sparkErr: String(e && e.message || e) }; }
  }
  async function call(action, args) {
    if (action === 'reports') return reportSparks();
    if (action === 'signals') return signalsLoad(false);
    const body = new URLSearchParams(Object.assign({ action, company: S.company || '', window: String(S.window), from_date: S.from, to_date: S.to }, args || {}));
    const res = await erpPost(action === 'insights' ? 'ceo_management_insights' : action === 'fin' ? 'ceo_finance' : API, body);
    let data = null;
    try { data = await res.json(); } catch (e) { /* non-JSON */ }
    if (!res.ok || !data || !data.message) {
      let msg = 'HTTP ' + res.status;
      try { const sm = JSON.parse(data._server_messages || '[]'); if (sm.length) msg = JSON.parse(sm[0]).message || msg; } catch (e) { /* keep status */ }
      if (data && data.exc_type) msg = data.exc_type + ': ' + msg;
      const err = new Error(String(msg).replace(/<[^>]+>/g, '')); err.status = res.status; throw err;
    }
    return data.message;
  }
  /* Leave Applications: show the document's Leave Approver as Owner instead of the logged-in user. */
  /* Show people's names instead of email IDs. Leave Applications show the Leave Approver as Owner. */
    /* Leave requests: shown only to the HR Manager and Leave Approver named on each application.
     Emails are shown as people's names. */
  const LA = new Map();      // Leave Application -> approver name or email
  const LAOK = new Map();    // Leave Application -> may this user see it?
  const NM = new Map();      // email -> full name
  const TRIED = new Set();   // emails already looked up
  const EMAIL = /[^\s,;:<>()"']+@[^\s,;:<>()"']+\.[A-Za-z]{2,}/g;
  const fromMail = m => String(m).split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  function person(v) {
    return String(v == null ? '' : v).replace(EMAIL, m => NM.get(m.toLowerCase()) || fromMail(m));
  }
  const isLeave = a => a && a.doctype === 'Leave Application' && a.name && !a.bundle;
  const canSee = a => !a || a.doctype !== 'Leave Application' || LAOK.get(a.name) === true;
  function leaveRows(d) {
    const out = [];
    if (!d) return out;
    ['rows', 'items', 'upcoming'].forEach(k => { if (Array.isArray(d[k])) out.push(...d[k]); });
    if (d.top) Object.keys(d.top).forEach(g => out.push(...(d.top[g] || [])));
    return out.filter(isLeave);
  }
  function applyLeaveOwner(d) {
    leaveRows(d).forEach(a => {
      const v = LA.get(a.name);
      if (v) { a.owner = v; a.owner_basis = 'Leave Approver'; a.unowned = false; }
    });
  }
  function hideLeave(d) {
    if (!d) return;
    ['rows', 'items', 'upcoming'].forEach(k => { if (Array.isArray(d[k])) d[k] = d[k].filter(canSee); });
    Object.keys(d.top || {}).forEach(g => {
      const before = (d.top[g] || []).length;
      d.top[g] = (d.top[g] || []).filter(canSee);
      if (d.counts_by_group) d.counts_by_group[g] = Math.max(0, (d.counts_by_group[g] || 0) - (before - d.top[g].length));
    });
  }
  async function getList(doctype, filters, fields) {
    try {
      const r = await post('frappe.client.get_list', { doctype, filters: JSON.stringify(filters), fields: JSON.stringify(fields), limit_page_length: '500' });
      return Array.isArray(r) ? r : [];   /* anything else would stop every view from rendering */
    } catch (e) { console.warn('CEO Command Centre: cannot read ' + doctype + ': ' + e.message); return []; }
  }
  /* find the field labelled "HR Manager" on Leave Application */
  async function hrField() {
    try {
      await frappe.model.with_doctype('Leave Application');
      const f = frappe.get_meta('Leave Application').fields.find(x =>
        String(x.label || '').trim() === 'HR Manager' && !['Section Break', 'Column Break', 'HTML'].includes(x.fieldtype));
      if (f) return f.fieldname;
      console.warn('CEO Command Centre: HR Manager field not found');
    } catch (e) { console.warn('CEO Command Centre: cannot load Leave Application fields: ' + e.message); }
    return null;
  }
  /* IDs that identify the logged-in user's Employee record */
  async function myEmployeeIds() {
    const rows = await getList('Employee', [['user_id', '=', me()]], ['name', 'employee_number']);
    return rows.flatMap(r => [r.name, r.employee_number]).filter(Boolean).map(v => String(v).trim().toLowerCase());
  }
  /* matches "100486", "100486 - Omar Saleh" or the user's email */
  function isMe(value, ids) {
    const v = String(value || '').trim().toLowerCase();
    if (!v) return false;
    return v === me().toLowerCase() || ids.some(id => v === id || (v.startsWith(id) && /^\s*-/.test(v.slice(id.length))));
  }
  function findEmails(x, out) {
    if (typeof x === 'string') (x.match(EMAIL) || []).forEach(m => out.add(m.toLowerCase()));
    else if (x && typeof x === 'object') Object.values(x).forEach(v => findEmails(v, out));
    return out;
  }
  async function enrichLeave(d) {
    const names = [...new Set(leaveRows(d).map(a => a.name))].filter(n => !LAOK.has(n));
    if (names.length) {
      const [hr, ids] = await Promise.all([hrField(), myEmployeeIds()]);
      const fields = ['name', 'leave_approver', 'leave_approver_name'].concat(hr ? [hr] : []);
      for (let i = 0; i < names.length; i += 200) {
        const rows = await getList('Leave Application', [['name', 'in', names.slice(i, i + 200)]], fields);
        rows.forEach(x => {
          LAOK.set(x.name, isMe(x.leave_approver, ids) || (!!hr && isMe(x[hr], ids)));
          const v = x.leave_approver_name || x.leave_approver; if (v) LA.set(x.name, v);
        });
      }
    }
    applyLeaveOwner(d);
    hideLeave(d);
    const emails = [...findEmails(d, new Set())].filter(m => !TRIED.has(m));
    for (let i = 0; i < emails.length; i += 200) {
      const part = emails.slice(i, i + 200);
      const users = await getList('User', [['name', 'in', part]], ['name', 'full_name']);
      users.forEach(u => { if (u.full_name && !u.full_name.includes('@')) NM.set(u.name.toLowerCase(), u.full_name); });
      const miss = part.filter(m => !NM.has(m));
      if (miss.length) {
        const staff = await getList('Employee', [['user_id', 'in', miss]], ['user_id', 'employee_name']);
        staff.forEach(e => { if (e.employee_name) NM.set(e.user_id.toLowerCase(), e.employee_name); });
      }
      part.forEach(m => TRIED.add(m));
    }
  }
  const INFLIGHT = new Map();   // one request per view and scope, shared by loads and prefetches
  function view(tab) {
    if (tab === 'overview') return { action: 'overview', args: {}, get: () => S.overview, set: d => { S.overview = d; } };
    if (tab === 'approvals') return { action: 'approvals', args: {}, get: () => S.appr, set: d => { S.appr = d; AP.sel.clear(); AP.detail = {}; } };
    if (tab === 'fin') { const sig = fxSig(); return { action: 'fin', args: { month: FX.month, compare: FX.compare, cost_center: FX.cc }, extra: sig,
      get: () => (S.fin && S.fin._sig === sig ? S.fin : null), set: d => { if (fxSig() === sig) { d._sig = sig; S.fin = d; } } }; }
    if (tab === 'insights' || tab === 'reports' || tab === 'signals') return { action: tab, args: {}, get: () => S[tab], set: d => { S[tab] = d; } };
    return { action: 'department', args: { department: tab }, get: () => S.dept[tab], set: d => { S.dept[tab] = d; } };
  }
  function fetchView(tab) {
    const v = view(tab), k = ckey(v.action, v.extra || v.args.department), scope = key();
    if (INFLIGHT.has(k)) return INFLIGHT.get(k);
   const p = call(v.action, v.args).then(async d => { await enrichLeave(d); d._key = scope; if (scope === key()) { v.set(d); cachePut(k, d); } return d; }).finally(() => INFLIGHT.delete(k));
    INFLIGHT.set(k, p); return p;
  }
  function fresh(tab) { const d = view(tab).get(); return d && d._key === key() && !d._stale; }
  function prefetch(tab) {
    if (disposed || fresh(tab) || !S.boot) return;
    fetchView(tab).then(() => { if (!disposed) render(); }, () => { /* shown when the tab is opened */ });
  }

  async function boot() {
    restore(); cacheOthers();
    if (S.period !== 'custom' || !S.from || !S.to || S.from > S.to) {   // presets are recomputed for today; only a custom range is kept as saved
      if (!PERIODS.some(p => p[0] === S.period) || S.period === 'custom') S.period = 'month';
      const p = periodRange(S.period); S.from = p[0]; S.to = p[1];
    }
    const cb = cacheGet(ckey('bootstrap', '', false)); if (cb) S.boot = cb.d;
    const bootP = call('bootstrap').then(d => { cachePut(ckey('bootstrap', '', false), d); return d; });
    load();                                                            // first view in parallel with bootstrap
    try {
      S.boot = await bootP;
      const valid = ['overview', 'approvals', 'signals'].concat(EXTRA_TABS().map(x => x[0]), S.boot.departments.map(d => d.key));
      if (!valid.includes(S.tab)) { S.notices.push('Your remembered tab is no longer available, so Overview is shown.'); S.tab = 'overview'; load(); }
      if (S.company && !S.boot.companies.some(c => c.name === S.company)) { S.notices.push('Your remembered company is not accessible any more; showing all permitted companies.'); S.company = ''; persist(); load(true); }
      if (![7, 14, 30].includes(Number(S.window))) S.window = 7;
      render();
    } catch (e) { if (!disposed && !S.boot) { S.error = e.message || String(e); S.busy = false; render(); } }
  }
  async function load(force) {
    const my = ++gen, tab = S.tab, v = view(tab), k = ckey(v.action, v.extra || v.args.department);
    let cur = v.get();
    if (!force && cur && cur._key === key() && !cur._stale) { S.busy = false; S.refreshError = ''; render(); return; }
    if (!force && (!cur || cur._key !== key())) { const c = cacheGet(k); if (c) { c.d._stale = true; c.d._savedAt = c.at; v.set(c.d); cur = c.d; } }
    if (force && cur) cur._stale = true;                                // keep showing it while the fresh copy loads
    S.busy = true; S.error = ''; S.refreshError = ''; render();
    try { await fetchView(tab); }
    catch (e) {
      if (my !== gen || disposed) return;
      const msg = e.message || String(e);
      if (/Company is not accessible/i.test(msg) && S.company) { S.company = ''; persist(); return load(true); }
      if (v.get() && v.get()._key === key()) S.refreshError = msg; else S.error = msg;
    }
    if (my !== gen || disposed) return;
    S.busy = false; render();
    if (tab === 'dmcc' && S.sub === 'performance') loadDMCC();
    if (tab === 'overview' && S.queueAll && !S.error && !S.refreshError) loadAll();
    if (tab === 'overview') setTimeout(() => prefetch('approvals'), 250);   // badge + instant Approvals tab
  }
  /* "View all": 100 rows per server call (each call re-runs every source), paged 25 at a time here. */
  async function loadAll() {
    const my = gen, request = ++queueGen, sp = Math.floor(S.page * 25 / 100), sig = [S.group, S.severity, S.q, key(), sp].join('|');
    if (S.allRows && S.allRows.sig === sig && !S.allRows.error) { render(); return; }
    S.allRows = { busy: true, rows: S.allRows?.rows || [], total: S.allRows?.total || 0, sig }; render();
        try {
      const d = await call('actions', { group: S.group || '', severity: S.severity || '', q: S.q || '', page: String(sp), page_size: '100' });
      await enrichLeave(d);
      if (my !== gen || request !== queueGen || disposed || !S.queueAll) return;
      S.allRows = { busy: false, rows: d.rows, total: d.total, sig, sp };
    } catch (e) {
      if (my !== gen || request !== queueGen || disposed || !S.queueAll) return;
      S.allRows = { busy: false, rows: [], total: 0, error: e.message, sig };
    }
    render();
  }

  /* ───────── Building blocks ───────── */
  function stateBox(state, title, detail) { return '<div class="cc-state ' + esc(state || '') + '" role="status"><strong>' + esc(t(title)) + '</strong>' + (detail ? '<span>' + esc(detail) + '</span>' : '') + '</div>'; }
  const ROWS = new Map();
  function remember(a) { ROWS.set(a.key, a); return a.key; }
  function sevPill(a) { return (a.group === 'decision' ? pill('Decision', 'decision') : '') + pill(SEV[a.severity] || a.severity, a.severity); }
  /* One action row: priority · what/why/where · owner · due · impact. Folds into two lines in narrow panels. */
  function actionRow(a, opts) {
    const id = remember(a), od = a.overdue_days;
    const due = a.due ? '<span class="' + (od ? 'bad-text' : '') + '">' + fmtDate(a.due) + '</span><small' + (od ? ' class="bad-text"' : '') + '>' + (od ? esc(daysTxt(od)) + ' ' + t('overdue') : esc(a.due_basis || '')) + '</small>'
      : '<span class="muted">—</span>' + (a.age_days != null ? '<small>' + esc(daysTxt(a.age_days)) + ' ' + t('old') + '</small>' : '');
    return '<button type="button" class="cc-row" data-key="' + esc(id) + '"><span class="cc-row-pri">' + sevPill(a) + '</span>'
      + '<span class="cc-row-main"><span class="cc-row-t">' + esc(a.title) + (a.bundle ? ' <span class="cc-pill muted">' + n0(a.bundle) + ' ' + t('items') + '</span>' : '') + '</span><span class="cc-row-r">' + esc(a.reason) + '</span>'
      + '<span class="cc-row-m">' + (opts && opts.dept ? '' : '<span>' + esc(deptLabel(a.dept)) + '</span>') + '<bdi>' + esc(a.doctype) + (a.name && !a.bundle ? ' · ' + esc(a.name) : '') + '</bdi>' + (a.company ? '<span>' + esc(a.company) + '</span>' : '') + '</span></span>'
      + '<span class="cc-row-own">' + (a.owner ? '<b>' + esc(a.owner) + '</b>' + (a.owner_basis && a.owner_basis !== 'unassigned' ? '<small>' + esc(a.owner_basis) + '</small>' : '') : '<b class="cc-unowned">' + t('Unassigned') + '</b>') + '</span>'
      + '<span class="cc-row-due">' + due + '</span><span class="cc-row-amt num">' + (a.amount != null ? money(a.amount, a.currency, 1) : '') + '</span></button>';
  }
  function actionList(rows, opts) {
    if (!rows.length) return stateBox('', 'No matching actions', (opts && opts.empty) || t('Nothing in this view needs attention for the selected scope.'));
    return '<div class="cc-rows">' + rows.map(a => actionRow(a, opts)).join('') + '</div>';
  }
  function kpi(o) {
    const inner = '<span class="cc-kpi-h"><span class="cc-kpi-l">' + esc(o.label) + '</span>' + (o.chip || '') + '</span><strong class="cc-kpi-v' + (o.tone ? ' ' + o.tone : '') + '">' + o.value + '</strong><span class="cc-kpi-s">' + (o.sub || '') + '</span>';
    return o.act ? '<button type="button" class="cc-kpi' + (o.on ? ' on' : '') + '" ' + o.act + ' aria-pressed="' + !!o.on + '"' + (o.tip ? ' title="' + esc(o.tip) + '"' : '') + '>' + inner + '</button>' : '<div class="cc-kpi">' + inner + '</div>';
  }
  const tag = (txt, cls) => '<span class="cc-tag' + (cls ? ' ' + cls : '') + '">' + txt + '</span>';
  function panel(title, body, meta, cls, aside) {
    return '<section class="cc-panel ' + (cls || '') + '"><header><h3>' + esc(title) + '</h3>' + (meta ? '<span class="cc-meta">' + meta + '</span>' : '') + (aside || '') + '</header>' + body + '</section>';
  }
  const matchSev = a => !S.severity || (S.severity === 'decision' ? a.group === 'decision' : S.severity === 'unowned' ? a.unowned && a.group !== 'verification' : S.severity === 'due_soon' ? (a.severity === 'due_soon' || (a.due && a.due >= today() && !a.overdue_days)) : S.severity === 'overdue' ? !!a.overdue_days : a.severity === S.severity);
  const matchQ = a => !S.q || (a.title + ' ' + a.owner + ' ' + a.name + ' ' + a.doctype + ' ' + a.reason + ' ' + (a.company || '')).toLowerCase().includes(S.q.toLowerCase());
  function searchBox(label) { return '<label class="cc-search">' + icon('search') + '<span class="sr-only">' + esc(t(label)) + '</span><input type="search" data-search data-fk="search" placeholder="' + esc(t(label)) + '" value="' + esc(S.q) + '"></label>'; }
  function pagerHTML(total, size, extra) {
    const pages = Math.max(1, Math.ceil(total / size));
    return '<div class="cc-pager"><span>' + n0(total) + ' ' + t('items') + ' · ' + (S.page + 1) + ' / ' + pages + '</span><span class="cc-pager-b"><button class="cc-btn sm" data-page="-1" data-fk="pgprev"' + (S.page <= 0 ? ' disabled' : '') + '>' + icon('prev', 'flip') + '<span class="sr-only">' + t('Previous') + '</span></button><button class="cc-btn sm" data-page="1" data-fk="pgnext"' + (S.page + 1 >= pages ? ' disabled' : '') + '>' + icon('next', 'flip') + '<span class="sr-only">' + t('Next') + '</span></button>' + (extra || '') + '</span></div>';
  }

  /* ───────── Toolbar: title · decisions · period · filters · refresh · language ───────── */
  const curData = () => (S.tab === 'fin' ? view('fin').get() : S.tab === 'overview' ? S.overview : S.tab === 'approvals' ? S.appr : S.tab === 'insights' || S.tab === 'reports' || S.tab === 'signals' ? S[S.tab] : S.dept[S.tab]);
  function decisionsCount() { return S.appr && S.appr._key === key() ? apItems().length : null; }
  function statusLine() {
    const d = curData();
    if (!d) return S.busy ? t('Loading…') : '';
    const bad = (d.sources || []).filter(s => srcDown(s) && s.scope !== 'external').length;
    const when = d._stale && d._savedAt ? t('Saved') + ' ' + new Date(d._savedAt).toTimeString().slice(0, 5) : t('Updated') + ' ' + String(d.retrieved || '').slice(11, 16);
    return esc(when) + (S.busy ? ' · <span class="cc-live">' + t('Updating…') + '</span>' : '') + (bad ? ' · <b>' + n0(bad) + ' ' + t(bad === 1 ? 'source unavailable' : 'sources unavailable') + '</b>' : '');
  }
  function toolbar() {
    const dc = decisionsCount(), urgent = S.appr && S.appr._key === key() ? apSummary(apItems()).tiers.urgent : 0, nf = S.company ? 1 : 0;
    return '<div class="cc-top"><div class="cc-top-t"><h2>' + t('CEO Command Centre') + '</h2><p role="status">' + statusLine() + '</p></div>'
      + '<div class="cc-top-c"><button type="button" class="cc-pend' + (dc ? ' on' : '') + '" data-tab="approvals" data-fk="pend" title="' + esc(t('Go to approvals')) + '"><i aria-hidden="true"></i><b class="num">' + (dc == null ? '…' : n0(dc)) + '</b><span>' + t('decisions') + '</span>' + (urgent ? '<em>' + n0(urgent) + ' ' + t('urgent') + '</em>' : '') + '</button>'
      + '<div class="cc-anchor"><button type="button" class="cc-btn cc-period" data-pop="period" data-fk="pop:period" aria-haspopup="dialog" aria-expanded="' + (UI.pop === 'period') + '" title="' + esc(t('Performance period')) + '">' + icon('cal') + '<span class="cc-period-t"><b>' + esc(periodName(S.period)) + '</b><span>' + esc(rangeLabel(S.from, S.to)) + '</span></span>' + icon('down', 'chev') + '</button>' + (UI.pop === 'period' ? periodPop() : '') + '</div>'
      + '<div class="cc-anchor"><button type="button" class="cc-btn' + (nf || Number(S.window) !== 7 ? ' on' : '') + '" data-pop="filters" data-fk="pop:filters" aria-haspopup="dialog" aria-expanded="' + (UI.pop === 'filters') + '">' + icon('filter') + '<span class="cc-btn-t">' + t('Filters') + '</span>' + (nf ? '<span class="cc-count">' + nf + '</span>' : '') + '</button>' + (UI.pop === 'filters' ? filtersPop() : '') + '</div>'
      + '<button type="button" class="cc-btn icon' + (S.busy ? ' busy' : '') + '" data-action="refresh" data-fk="refresh" aria-label="' + esc(t('Refresh data')) + '" title="' + esc(t('Refresh data')) + '" aria-busy="' + S.busy + '">' + icon('refresh') + '</button></div>'
      + '<div class="cc-lang" role="group" aria-label="Language / اللغة"><button type="button" data-lang="en" data-fk="lang:en" lang="en" aria-pressed="' + (S.lang === 'en') + '">English</button><button type="button" data-lang="ar" data-fk="lang:ar" lang="ar" aria-pressed="' + (S.lang === 'ar') + '">العربية</button></div></div>';
  }
  function filtersPop() {
    const cos = S.boot?.companies || [], q = UI.fs.toLowerCase(), list = cos.filter(c => !q || c.name.toLowerCase().includes(q) || c.name === UI.fd.company);
    return '<div class="cc-pop cc-pop-f" role="dialog" aria-label="' + esc(t('Filters')) + '"><div class="cc-pop-b"><div class="cc-ff"><label for="cc-f-co">' + t('Company') + '</label>'
      + (cos.length > 8 ? '<input type="search" class="cc-input" data-fs data-fk="fs" value="' + esc(UI.fs) + '" placeholder="' + esc(t('Company')) + '…" aria-label="' + esc(t('Company')) + '">' : '')
      + '<select id="cc-f-co" class="cc-input" data-fd="company" data-fk="fd:company"><option value="">' + t('All permitted companies') + '</option>' + list.map(c => '<option value="' + esc(c.name) + '"' + (UI.fd.company === c.name ? ' selected' : '') + '>' + esc(c.name) + ' (' + esc(c.currency) + ')</option>').join('') + '</select></div>'
      + '<div class="cc-ff"><span id="cc-f-w">' + t('Action due window') + '</span><div class="cc-segs" role="group" aria-labelledby="cc-f-w">' + [7, 14, 30].map(w => '<button type="button" data-fw="' + w + '" data-fk="fw:' + w + '" aria-pressed="' + (Number(UI.fd.window) === w) + '">' + w + ' ' + t('days') + '</button>').join('') + '</div></div></div>'
      + '<div class="cc-pop-f2"><button type="button" class="cc-btn" data-fclear="1" data-fk="fclear">' + t('Clear all') + '</button><button type="button" class="cc-btn primary" data-fapply="1" data-fk="fapply">' + t('Apply') + '</button></div></div>';
  }
  function periodPop() {
    return '<div class="cc-pop cc-pop-p' + (UI.cal ? ' has-cal' : '') + '" role="dialog" aria-label="' + esc(t('Performance period')) + '"><div class="cc-presets"><p class="cc-pop-h">' + t('Performance period') + '</p>'
      + PGROUPS.map(g => '<div class="cc-pg">' + g.map(k => { const on = UI.cal ? k === 'custom' : S.period === k, r = k === 'custom' ? null : periodRange(k);
        return '<button type="button" class="cc-preset' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-preset="' + k + '" data-fk="preset:' + k + '"><span>' + esc(periodName(k)) + '</span>' + (r ? '<small>' + esc(rangeLabel(r[0], r[1])) + '</small>' : '') + '</button>'; }).join('') + '</div>').join('')
      + '<p class="cc-pop-note">' + t('Actions cover all open work; the period applies to performance only.') + '</p></div>' + (UI.cal ? calendar() : '') + '</div>';
  }
  function calendar() {
    const c = UI.cal, v = c.view, first = weekStart(v), mon = v.slice(0, 7), td = today(), fd = c.focus && c.focus.slice(0, 7) === mon ? c.focus : v;
    let wd = '', rows = '';
    for (let i = 0; i < 7; i++) { let w = ''; try { w = new Intl.DateTimeFormat(loc(), { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(ms(addDays(first, i)))); } catch (e) { /* blank */ } wd += '<span role="columnheader">' + esc(w) + '</span>'; }
    for (let r = 0; r < 6; r++) {
      rows += '<div role="row" class="cc-cal-r">';
      for (let i = 0; i < 7; i++) {
        const d = addDays(first, r * 7 + i), end = d === c.from || d === c.to, inR = c.from && c.to && d > c.from && d < c.to, fut = d > td;
        rows += '<button type="button" role="gridcell" class="cc-day' + (d.slice(0, 7) !== mon ? ' out' : '') + (d === td ? ' today' : '') + (inR ? ' in' : '') + (end ? ' end' : '') + (c.from && c.to && d === c.from && d !== c.to ? ' s' : '') + (c.from && c.to && d === c.to && d !== c.from ? ' e' : '')
          + '" data-day="' + d + '" data-fk="day:' + d + '" tabindex="' + (d === fd ? 0 : -1) + '" aria-pressed="' + end + '" aria-label="' + esc(fmtD(d, 1)) + '"' + (fut ? ' disabled' : '') + '><bdi>' + (+d.slice(8)) + '</bdi></button>';
      }
      rows += '</div>';
    }
    const ok = c.from && c.to, long = ok && diff(c.from, c.to) > 400;
    let title = v; try { title = new Intl.DateTimeFormat(loc(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(ms(v))); } catch (e) { /* ISO */ }
    const msg = long ? '<b class="bad-text">' + t('The performance period is limited to 400 days.') + '</b>' : ok ? esc(rangeLabel(c.from, c.to)) + ' · ' + esc(daysTxt(diff(c.from, c.to) + 1)) : esc(t(c.from ? 'Select an end date' : 'Select a start date'));
    return '<div class="cc-cal"><div class="cc-cal-h"><button type="button" class="cc-btn icon ghost" data-calnav="-1" data-fk="calprev" aria-label="' + esc(t('Previous month')) + '">' + icon('prev', 'flip') + '</button><b aria-live="polite">' + esc(title) + '</b>'
      + '<button type="button" class="cc-btn icon ghost" data-calnav="1" data-fk="calnext" aria-label="' + esc(t('Next month')) + '"' + (addMonths(v, 1) > td ? ' disabled' : '') + '>' + icon('next', 'flip') + '</button></div>'
      + '<div class="cc-cal-g" role="grid" aria-label="' + esc(title) + '"><div class="cc-cal-r wd" role="row">' + wd + '</div>' + rows + '</div>'
      + '<div class="cc-cal-f"><span aria-live="polite">' + msg + '</span><span><button type="button" class="cc-btn" data-popclose="1" data-fk="calcancel">' + t('Cancel') + '</button> <button type="button" class="cc-btn primary" data-calapply="1" data-fk="calapply"' + (ok && !long ? '' : ' disabled') + '>' + t('Apply') + '</button></span></div></div>';
  }
  function chips() {
    if (!S.company) return '';
    return '<div class="cc-chiprow"><span class="cc-chip"><span class="muted">' + t('Company') + '</span> <bdi>' + esc(S.company) + '</bdi><button type="button" data-rmco="1" data-fk="rmco" aria-label="' + esc(t('Remove filter') + ': ' + S.company) + '">' + icon('x') + '</button></span></div>';
  }
  function tabs() {
    const m = S.overview?.matrix || {}, dc = decisionsCount();
    const items = [['overview', t('Overview')], ['approvals', t('Approvals')], ['signals', t('Signals')]].concat(EXTRA_TABS().map(x => [x[0], t(x[1])]), depts().map(d => [d.key, t(d.label)]));
    return '<div class="cc-tabs" role="tablist" aria-label="' + esc(t('Sections')) + '">' + items.map(([k, l]) => {
      const c = m[k], hot = c ? (c.critical || 0) + (c.overdue || 0) : 0;
      const sigN = k === 'signals' && S.signals ? (S.signals.signals || []).filter(x => x.status === 'Open').length : 0;
      const badge = k === 'signals' ? (sigN ? '<span class="cc-badge" title="' + esc(t('New signals')) + '">' + n0(sigN) + '</span>' : '') : k === 'approvals' ? (dc ? '<span class="cc-badge' + (S.appr && apSummary(apItems()).tiers.urgent ? ' bad' : '') + '" title="' + esc(t('Waiting for your decision')) + '">' + n0(dc) + '</span>' : '')
        : k !== 'overview' && hot ? '<span class="cc-badge" title="' + esc(t('Critical') + ' + ' + t('Overdue')) + '">' + n0(hot) + '</span>' : '';
      return '<button role="tab" id="cc-tab-' + k + '" data-tab="' + k + '" data-fk="tab:' + k + '" aria-selected="' + (S.tab === k) + '" aria-controls="cc-panel" tabindex="' + (S.tab === k ? 0 : -1) + '" title="' + esc(l) + '"><span>' + esc(l) + '</span>' + badge + '</button>';
    }).join('') + '</div>';
  }
  function healthBlock(sources, deptKey) {
    const list = (sources || []).filter(s => ceoSrc(s) && (!deptKey || s.dept === deptKey || s.dept === 'all'));
    const bad = list.filter(s => !['complete', 'configured'].includes(s.state));
    return '<details class="cc-health"' + (bad.some(s => ['restricted', 'unavailable'].includes(s.state)) && deptKey ? ' open' : '') + '><summary>' + icon('down', 'chev') + '<b>' + t('Source health') + '</b>'
      + (bad.length ? pill(n0(bad.length) + ' / ' + n0(list.length) + ' ' + t('need attention'), 'warn') : pill(n0(list.length) + ' ' + t('sources') + ' · ' + t('Complete'), 'good')) + '</summary>'
      + '<div class="cc-hl">' + list.map(s => '<div class="cc-hl-r"><span><b>' + esc(s.label) + '</b><small><bdi>' + esc((s.doctypes || []).join(', ')) + '</bdi>' + (s.message ? ' · ' + esc(s.message) : '') + '</small></span>'
        + '<span>' + pill(STATE_TEXT[s.state] || s.state, s.state === 'complete' || s.state === 'configured' ? 'good' : s.state === 'partial' || s.state === 'not_configured' ? 'warn' : 'bad') + (s.scope === 'unscoped' ? ' ' + pill('No company link', 'muted') : '') + '</span></div>').join('') + '</div></details>';
  }

  /* ───────── Overview ───────── */
  function overview() {
    const d = S.overview; if (!d) return '';
    const tot = d.totals, cg = d.counts_by_group, m = d.matrix || {};
    const topDept = k => { const x = depts().map(dd => [dd.key, (m[dd.key] || {})[k] || 0]).sort((a, b) => b[1] - a[1])[0]; return x && x[1] ? tag(t('Most in') + ' ' + esc(deptLabel(x[0])) + ' · ' + n0(x[1])) : ''; };
    const ap = S.appr && S.appr._key === key() ? apSummary(apItems()) : null;
    const apVal = ap ? Object.keys(ap.value).slice(0, 1).map(c => money(ap.value[c], c, 1)).join('') : '';
    const sevOn = k => S.severity === k;
    let h = '<div class="cc-kpis">'
      + kpi({ label: t('My decisions'), value: n0(ap ? ap.total : null), act: 'data-tab="approvals"', chip: ap && ap.tiers.urgent ? tag(n0(ap.tiers.urgent) + ' ' + t('urgent'), 'bad') : '',
        sub: ap ? (apVal ? t('Value awaiting') + ' ' + apVal + ' · ' : '') + t('Oldest waiting') + ' ' + esc(daysTxt(ap.oldest)) : esc(t('Checking the latest status…')), tip: t('Go to approvals') })
      + kpi({ label: t('Critical issues'), value: n0(tot.critical), tone: tot.critical ? 'bad' : '', act: 'data-att="critical"', on: sevOn('critical'), chip: topDept('critical'), sub: esc(t('Safety, compliance or exposure flags')) })
      + kpi({ label: t('Overdue'), value: n0(tot.overdue), tone: tot.overdue ? 'bad' : '', act: 'data-att="overdue"', on: sevOn('overdue'), chip: tot.oldest_due ? tag(t('Oldest') + ' ' + esc(fmtD(tot.oldest_due, 1))) : '', sub: esc(t('Past a recorded due date')) })
      + '</div><p class="cc-legend">' + t('These counts can overlap and should not be added together.') + '</p>';
    const grp = S.group || (cg.decision ? 'decision' : 'escalation');
    let rows, foot;
    if (S.queueAll && S.allRows) { const off = (S.page * 25) % 100; rows = S.allRows.rows.slice(off, off + 25); foot = pagerHTML(S.allRows.total, 25, '<button class="cc-btn sm ghost" data-action="view-top" data-fk="viewtop">' + t('Top items') + '</button>'); }
    else { rows = (d.top[grp] || []).filter(a => matchSev(a) && matchQ(a)); foot = cg[grp] > (d.top[grp] || []).length ? '<div class="cc-pager"><span>' + t('Showing') + ' ' + n0((d.top[grp] || []).length) + ' ' + t('of') + ' ' + n0(cg[grp]) + '</span><button class="cc-btn sm" data-action="view-all" data-fk="viewall">' + t('View all') + '</button></div>' : ''; }
    const queue = '<div class="cc-qbar"><div class="cc-chips" role="group" aria-label="' + esc(t('Action queue')) + '">' + CEO_GROUPS.map(([k, l]) => '<button type="button" data-group="' + k + '" data-fk="grp:' + k + '" aria-pressed="' + (grp === k) + '">' + t(l) + ' <b>' + n0(cg[k]) + '</b></button>').join('') + '</div>' + searchBox('Search actions') + '</div>'
      + (S.severity ? '<div class="cc-note">' + esc(t(S.severity === 'unowned' ? 'Unowned' : SEV[S.severity] || S.severity)) + ' <button class="cc-link" data-action="clear-sev" data-fk="clearsev">' + t('Show everything') + '</button></div>' : '')
      + (S.queueAll && S.allRows?.error ? stateBox('error', 'Source unavailable', S.allRows.error) : S.queueAll && S.allRows?.busy && !rows.length ? skelRows(6) : '<div' + (S.queueAll && S.allRows?.busy ? ' class="cc-dim" inert aria-busy="true"' : '') + '>' + actionList(rows) + '</div>') + foot;
    h += '<div class="cc-main2">' + panel(t('Action queue'), queue, '', 'cc-queue') + '<div class="cc-stack">' + matrixPanel(d) + '</div></div>';
    h += pulsePanel(d.performance) + healthBlock(d.sources);
    return h;
  }
  function matrixPanel(d) {
    const head = '<div class="cc-mx-r cc-mx-h" aria-hidden="true"><span>' + t('Department') + '</span><span>' + t('Decisions') + '</span><span>' + t('Critical') + '</span><span>' + t('Overdue') + '</span><span class="cc-mx-x">' + t('Oldest due') + '</span></div>';
    const num = (v, bad) => '<span class="num' + (v ? (bad ? ' bad-text' : '') : ' zero') + '">' + n0(v || 0) + '</span>';
    const body = depts().map(x => {
      const m = d.matrix[x.key] || {}, unavailable = (d.sources || []).filter(s => s.dept === x.key && srcDown(s)).length;
      return '<button type="button" class="cc-mx-r" data-tab="' + x.key + '" data-fk="mx:' + x.key + '" aria-label="' + esc(t(x.label) + ': ' + t('Critical') + ' ' + (m.critical || 0) + ', ' + t('Overdue') + ' ' + (m.overdue || 0)) + '"><span class="cc-mx-n"><b>' + esc(t(x.label)) + '</b>'
        + (unavailable ? '<small class="bad-text">' + n0(unavailable) + ' ' + t(unavailable === 1 ? 'source unavailable' : 'sources unavailable') + '</small>' : '') + '</span>'
        + num(m.decision) + num(m.critical, 1) + num(m.overdue, 1) + '<span class="cc-mx-x cc-mx-d">' + (m.oldest_due ? fmtDate(m.oldest_due) : '<span class="muted">—</span>') + '</span></button>';
    }).join('');
    return panel(t('Departments'), '<div class="cc-mx">' + head + body + '</div>', '', 'cc-matrix');
  }
  function upcomingList(list, all, idxAttr) {
    const shown = all ? list : list.slice(0, 6);
    return '<ul class="cc-up">' + shown.map(u => '<li><button type="button" ' + idxAttr(u) + '><time>' + esc(fmtD(u.date, 0)) + '</time><span><b>' + esc(u.title) + '</b><small>' + esc(u.kind) + (S.tab === 'overview' ? ' · ' + esc(deptLabel(u.dept)) : '') + (u.owner ? ' · ' + esc(u.owner) : '') + '</small></span><span class="num">' + (u.amount != null ? money(u.amount, u.currency, 1) : '') + '</span></button></li>').join('') + '</ul>';
  }
  function upcomingPanel(list, total, horizon) {
    list = (list || []).filter(u => !S.q || (u.title + ' ' + u.kind).toLowerCase().includes(S.q.toLowerCase()));
    const body = list.length ? upcomingList(list, S.upAll, u => 'data-up="' + S.overview.upcoming.indexOf(u) + '"') + (list.length > 6 ? '<div class="cc-pager"><span>' + t('Showing') + ' ' + n0(S.upAll ? list.length : 6) + ' ' + t('of') + ' ' + n0(total) + '</span><button class="cc-btn sm" data-action="up-all" data-fk="upall">' + t(S.upAll ? 'Show fewer' : 'Show all') + '</button></div>' : '')
      : stateBox('', 'No dated commitments in this window', 'Sources without dates cannot appear here.');
    return panel(t('Upcoming commitments'), body, esc(t('Today') + ' – ' + fmtD(horizon || today(), 0)), 'cc-upc');
  }
  function coTable(rows, cols) {
    if (!rows || !rows.length) return '<p class="muted">No records in this scope.</p>';
    return '<div class="cc-table-wrap"><table><thead><tr>' + cols.map(c => '<th' + (c[2] ? ' class="num"' : '') + '>' + esc(c[0]) + '</th>').join('') + '</tr></thead><tbody>' + rows.map(r => '<tr>' + cols.map(c => '<td' + (c[2] ? ' class="num"' : '') + '>' + c[1](r) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  }
  function pulsePanel(p) {
    p = p || {};
    const s = p.sales?.by_company, fin = p.finance || {}, cells = [];
    if (s) cells.push('<div><h4>Sales · <bdi class="ltr">' + esc(rangeLabel(s.period[0], s.period[1])) + '</bdi></h4>' + coTable(s.rows, [['Company', r => esc(r.company)], ['Invoiced', r => money(r.invoiced, r.currency, 1), 1], ['Target', r => r.target ? money(r.target, r.currency, 1) : '<span class="muted">Not set</span>', 1], ['Attainment', r => r.attainment != null ? attain(r.attainment) : '—', 1]])
      + '<p class="cc-basis">' + esc(s.basis) + (s.target_state !== 'available' ? ' Targets: CEO Sales Target has no Overall records for this period.' : '') + '</p></div>');
    if (fin.cash) cells.push('<div><h4>Cash & bank · today</h4>' + coTable(fin.cash.rows, [['Company', r => esc(r.company)], ['Balance', r => money(r.amount, r.currency, 1), 1]]) + '<p class="cc-basis">' + esc(fin.cash.basis) + '</p></div>');
    if (fin.receivables) cells.push('<div><h4>Receivables · today</h4>' + coTable(fin.receivables.rows, [['Company', r => esc(r.company)], ['Outstanding', r => money(r.outstanding, r.currency, 1), 1], ['Overdue', r => money(r.overdue, r.currency, 1), 1]]) + '<p class="cc-basis">' + esc(fin.receivables.basis) + '</p></div>');
    if (fin.collections) cells.push('<div><h4>Customer receipts in period</h4>' + coTable(fin.collections.rows, [['Company', r => esc(r.company)], ['Received', r => money(r.amount, r.currency, 1), 1], ['Entries', r => n0(r.count), 1]]) + '<p class="cc-basis">' + esc(fin.collections.basis) + '</p></div>');
    Object.keys(p).forEach(k => { if (p[k]?.error) cells.push('<div>' + stateBox(p[k].error.state, deptLabel(k) + ' · ' + (STATE_TEXT[p[k].error.state] || 'Unavailable'), p[k].error.message) + '</div>'); });
    if (!cells.length) return '';
    return panel(t('Company pulse'), '<div class="cc-pulse">' + cells.join('') + '</div>', esc('Each company in its own currency; nothing is converted or summed across currencies.'));
  }
  function attain(v) { return '<span class="cc-att"><span class="cc-att-b"><i style="width:' + Math.max(0, Math.min(100, v)).toFixed(1) + '%"></i></span>' + pct(v) + '</span>'; }

  /* ───────── Management Insights (CEO) ───────── */
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function chg(cur, prev) { if (!prev || cur == null) return '<span class="muted">—</span>'; const v = 100 * (cur - prev) / Math.abs(prev); return '<span class="' + (v < 0 ? 'cc-neg' : 'cc-pos') + '">' + (v > 0 ? '+' : '') + pct(v) + '</span>'; }
  function insights() {
    const d = S.insights; if (!d) return '';
    const m = d.meta, s = d.sales, c = d.collections, r = d.receivables, cb = d.cash_bank, iv = d.inventory, o = d.orders, p = d.payments, CUR = m.currency;
    const mon = MONTHS[Number(m.month_from.slice(5, 7)) - 1] + ' ' + m.month_from.slice(0, 4);
    let h = '<p class="cc-basis">' + esc(t('As of') + ' ' + m.asof + ' · ' + t('the end of the selected period') + (m.company ? ' · ' + m.company : ' · ' + t('All permitted companies'))) + '</p>';
    h += '<div class="cc-kpis cc-kpis-d">'
      + kpi({ label: t('Sales') + ' · ' + mon, value: money(s.month, CUR, 1), sub: t('Previous month') + ' ' + money(s.prev_month, CUR, 1) })
      + kpi({ label: t('Sales year to date'), value: money(s.ytd, CUR, 1), sub: t('vs last year') + ' ' + chg(s.ytd, s.ly_ytd) + ' · ' + t('target to date') + ' ' + pct(100 * s.ytd / (s.ytd_target_to_date || 1)) })
      + kpi({ label: t('Collected') + ' · ' + mon, value: money(c.month, CUR, 1), sub: t('Year to date') + ' ' + money(c.ytd, CUR, 1) })
      + kpi({ label: t('Receivables outstanding'), value: money(r.outstanding, CUR, 1), tone: r.overdue ? 'warn' : '', sub: t('Overdue') + ' ' + money(r.overdue, CUR, 1) + ' · ' + n0(r.invoices) + ' ' + t('invoices') })
      + kpi({ label: t('Cash & bank'), value: money(cb.closing, CUR, 1), sub: t('Bank') + ' ' + money(cb.bank, CUR, 1) + ' · ' + t('Cash') + ' ' + money(cb.cash, CUR, 1) })
      + kpi({ label: t('Stock value'), value: money(iv.stock_value, CUR, 1), sub: t('Purchased') + ' ' + money(iv.purchased_month, CUR, 1) + ' · ' + t('to bill') + ' ' + money(iv.to_bill, CUR, 1) })
      + '</div>';
    const yr = m.asof.slice(0, 4), ly = String(Number(yr) - 1), mx = Math.max(1, ...s.months.map(x => Math.max(x.current || 0, x.previous || 0)));
    const bar = (v, cls) => '<span class="cc-att-b ' + (cls || '') + '"><i style="width:' + (100 * (v || 0) / mx).toFixed(1) + '%"></i></span>';
    h += panel(t('Sales by month') + ' · ' + yr + ' ' + t('vs') + ' ' + ly, coTable(s.months.map(x => Object.assign({ label: MONTHS[x.month - 1] }, x)), [[t('Month'), x => esc(t(x.label))],
      [yr, x => x.current == null ? '<span class="muted">—</span>' : '<span class="cc-ins-bar">' + bar(x.current) + money(x.current, CUR, 1) + '</span>', 1],
      [ly, x => '<span class="cc-ins-bar">' + bar(x.previous, 'prev') + money(x.previous, CUR, 1) + '</span>', 1], [t('Change'), x => chg(x.current, x.previous), 1]])
      + '<p class="cc-basis">' + esc(t('Year to date') + ' ' + yr + ': ') + money(s.ytd, CUR) + ' · ' + esc(t('same period') + ' ' + ly + ': ') + money(s.ly_ytd, CUR) + ' · ' + esc(t('Company target') + ' ' + yr + ': ') + money(s.ytd_target, CUR) + '</p>', '', 'cc-ins');
    h += panel(t('Locations: achieved vs target'), coTable(d.locations, [[t('Location'), x => '<b>' + esc(x.location) + '</b> <span class="muted">· ' + n0(x.salespeople) + '</span>'],
      [mon, x => money(x.month, CUR, 1), 1], [t('Monthly target'), x => x.target ? money(x.target, CUR, 1) : '<span class="muted">' + t('Not set') + '</span>', 1], [t('Month %'), x => x.pct_month == null ? '<span class="muted">—</span>' : attain(x.pct_month), 1],
      [t('Previous month'), x => money(x.prev_month, CUR, 1), 1], [t('Year to date'), x => money(x.ytd, CUR, 1), 1], [t('YTD %'), x => x.pct_ytd == null ? '<span class="muted">—</span>' : attain(x.pct_ytd), 1]])
      + '<p class="cc-basis">' + esc(t('Sales Team share of invoices, grouped by Sales Person location; target = the salespeople\'s monthly targets (Sales Person), YTD target = monthly target × months elapsed. Management accounts excluded, as in the previous location reports.')) + '</p>', '', 'cc-ins');
    h += '<div class="cc-ins-2">' + panel(t('Sales orders') + ' · ' + mon, '<div class="cc-kpis cc-kpis-d">' + kpi({ label: t('New orders'), value: n0(o.new), sub: money(o.value, CUR, 1) }) + kpi({ label: t('Fully invoiced'), value: n0(o.invoiced) })
        + kpi({ label: t('Pending billing'), value: n0(o.pending), tone: o.pending ? 'warn' : '' }) + kpi({ label: t('Closed'), value: n0(o.closed) }) + '</div>', '', 'cc-ins')
      + panel(t('Payments') + ' · ' + mon, '<div class="cc-kpis cc-kpis-d">' + kpi({ label: t('Paid out'), value: money(p.total, CUR, 1) }) + p.by_party.map(x => kpi({ label: t(x.party_type === 'Supplier' ? 'Suppliers' : x.party_type === 'Employee' ? 'Employees' : x.party_type), value: money(x.value, CUR, 1), sub: n0(x.count) + ' ' + t('payments') })).join('')
        + kpi({ label: t('Petty cash'), value: money(p.petty_cash, CUR, 1), sub: t('cash accounts, credits') }) + '</div>', '', 'cc-ins') + '</div>';
    const acc = cb.accounts.slice(0, 15);
    h += panel(t('Cash & bank accounts') + ' · ' + m.asof, coTable(acc, [[t('Account'), x => '<bdi>' + esc(x.name) + '</bdi> <span class="muted">· ' + esc(t(x.type)) + '</span>'], [t('Company'), x => esc(x.company)], [t('Opening'), x => money(x.opening, CUR), 1], [t('In'), x => money(x.in, CUR), 1], [t('Out'), x => money(x.out, CUR), 1], [t('Closing'), x => '<b>' + money(x.closing, CUR) + '</b>', 1]])
      + (cb.accounts.length > acc.length ? '<p class="cc-basis">' + esc(t('Largest 15 of') + ' ' + cb.accounts.length + ' ' + t('accounts; the totals above include all.')) + '</p>' : ''), '', 'cc-ins');
    h += '<p class="cc-basis">' + esc(t('Sales are submitted Sales Invoices before VAT, returns net. Collected = customer receipts (Payment Entry, VAT included). Paid out = Payment Entries of type Pay. Petty cash = credits on cash accounts. Cash & bank = ledger balance of every Bank and Cash account. Stock value = current stock value in all warehouses.')) + '</p>';
    return h;
  }
  function sparkLabel(l) { return /^\d{4}-\d{2}$/.test(l) ? t(MONTHS[Number(l.slice(5, 7)) - 1]) + ' ' + l.slice(0, 4) : /^\d{4}-\d{2}-\d{2}$/.test(l) ? fmtD(l, 0) : t(l); }
  function sparkVal(s, v) { return s.unit === 'SAR' ? money(v, 'SAR', 1) : '<bdi class="ltr">' + n0(v) + '</bdi>'; }
  /* bars: 12 periods, the last one still running (drawn lighter); headline = last complete period vs the one before.
     cats: largest groups as horizontal bars; expiry series lead with the expired count. */
  function reportSpark(d, key) {
    if (!key) return '';
    const s = d.sparks && d.sparks.series && d.sparks.series[key];
    if (!s) return d.sparks || d.sparkErr ? '<span class="cc-spark-na muted">' + t('Preview unavailable') + '</span>' : '<span class="cc-spark-sk" aria-hidden="true"></span>';
    const v = s.values || [], L = s.labels || [];
    if (s.kind === 'cats') {
      if (s.months) {
        const soon = v.slice(1).reduce((a, b) => a + b, 0);
        return '<span class="cc-spark"><span class="cc-spark-h"><b class="' + (v[0] ? 'cc-neg' : '') + '">' + n0(v[0]) + ' ' + t('expired') + '</b><small>' + n0(soon) + ' ' + t('in the next 6 months') + '</small></span>'
          + sparkBars(v.slice(1), L.slice(1), null, -1, s) + '<small class="cc-spark-c">' + esc(t(s.caption)) + '</small></span>';
      }
      const tot = v.reduce((a, b) => a + b, 0), mx = Math.max(1, ...v);
      return '<span class="cc-spark"><span class="cc-spark-h"><b>' + sparkVal(s, tot) + '</b><small>' + t('total') + '</small></span><span class="cc-spark-rows">'
        + v.slice(0, 6).map((x, i) => '<span class="cc-spark-row"><span class="cc-spark-l" title="' + esc(t(L[i])) + '">' + esc(t(L[i])) + '</span><span class="cc-spark-t"><i class="' + (s.bad_from != null && i >= s.bad_from ? 'bad' : '') + '" style="width:' + (100 * x / mx).toFixed(1) + '%"></i></span><span class="cc-spark-v">' + sparkVal(s, x) + '</span></span>').join('')
        + '</span><small class="cc-spark-c">' + esc(t(s.caption)) + '</small></span>';
    }
    const n = v.length, last = v[n - 2], prev = v[n - 3];
    const head = s.target ? '<b>' + pct(100 * last / s.target) + '</b><small>' + t('of target') + ' · ' + esc(sparkLabel(L[n - 2])) + '</small>'
      : '<b>' + sparkVal(s, last) + '</b><small>' + esc(sparkLabel(L[n - 2])) + ' · ' + chg(last, prev) + '</small>';
    return '<span class="cc-spark"><span class="cc-spark-h">' + head + '</span>' + sparkBars(v, L, s.target, n - 1, s) + '<small class="cc-spark-c">' + esc(t(s.caption)) + '</small></span>';
  }
  function sparkBars(v, L, target, partial, s) {
    const W = 120, H = 34, n = Math.max(1, v.length), mx = Math.max(1, target || 0, ...v), bw = W / n, fmt = x => (s.unit === 'SAR' ? Math.round(x).toLocaleString('en') + ' SAR' : String(x));
    const desc = v.map((x, i) => sparkLabel(L[i]) + ' ' + fmt(x)).join(', '), ty = target ? (H - (H - 2) * target / mx).toFixed(2) : 0;
    return '<svg class="cc-spark-g" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(t(s.caption) + ': ' + desc) + '">'
      + v.map((x, i) => { const h = Math.max(x ? 1.5 : 0, (H - 2) * x / mx); return '<rect class="' + (i === partial ? 'p' : partial === n - 1 && i === n - 2 ? 'k' : '') + '" x="' + (i * bw + 1).toFixed(2) + '" y="' + (H - h).toFixed(2) + '" width="' + Math.max(1, bw - 2).toFixed(2) + '" height="' + h.toFixed(2) + '"><title>' + esc(sparkLabel(L[i]) + ': ' + fmt(x)) + '</title></rect>'; }).join('')
      + (target ? '<line class="tg" x1="0" x2="' + W + '" y1="' + ty + '" y2="' + ty + '"/>' : '') + '</svg>';
  }
  function reportsTab() {
    const d = S.reports || { links: REPORT_LINKS }, groups = {};
    const note = d.sparkErr ? '<div class="cc-note warn">' + esc(t('Report previews could not be loaded:')) + ' ' + esc(d.sparkErr) + '</div>' : '';
    d.links.forEach(x => { (groups[x[0]] = groups[x[0]] || []).push(x); });
    const url = (ty, n) => ty === 'DocType' ? '/app/' + String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : ty === 'Dashboard' ? '/app/dashboard-view/' + encodeURIComponent(n) : '/app/query-report/' + encodeURIComponent(n);
    return '<p class="cc-basis">' + esc(t('ERP reports from the former Management Reports and Sales Comparison workspaces. Each report keeps its own ERP permissions.')) + (d.sparks ? ' ' + esc(t('Previews as of')) + ' ' + fmtDate(d.sparks.asof) + '.' : '') + '</p>' + note + Object.keys(groups).map(g => panel(t(g), '<div class="cc-links">' + groups[g].map(x => '<a class="cc-linkcard cc-rcard" href="' + esc(url(x[1], x[2])) + '"><b>' + esc(x[2]) + '</b><span class="muted">' + esc(t(x[1] === 'DocType' ? 'Form / list' : x[1] === 'Dashboard' ? 'Chart dashboard' : 'Report')) + '</span>' + reportSpark(d, REPORT_SPARK[x[2]]) + '</a>').join('') + '</div>', n0(groups[g].length))).join('');
  }

  /* ───────── Department tab ───────── */
  /* ───────── Signals: rule-based alerts and recommendations (server script ceo_signals, DocType CEO Signal) ───────── */
  const SIG_KINDS = [['Risk', 'Risks'], ['Opportunity', 'Opportunities'], ['Anomaly', 'Anomalies'], ['Recommendation', 'Recommendations'], ['Financial Comment', 'Financial comments']];
  const SIG_GROUP = { collection_calls: 'Action suggestions', credit_hold: 'Action suggestions', reorder_list: 'Action suggestions', todo_backlog: 'Process improvements', quote_followup: 'Process improvements', supplier_price_gap: 'Cost optimisation', expense_growth: 'Cost optimisation',
    fin_margin_drop: 'Profitability', fin_net_loss: 'Profitability', fin_net_margin_ytd: 'Profitability', fin_cogs_vs_revenue: 'Profitability', fin_expense_jump: 'Profitability',
    fin_revenue_ytd: 'Growth', fin_cash_drop: 'Cash & balance sheet', fin_dso_up: 'Cash & balance sheet', fin_inventory_build: 'Cash & balance sheet', fin_leverage: 'Cash & balance sheet',
    /* Admin & HR, Production and Logistics recommendations */
    hr_decisions: 'Action suggestions', leave_unapproved: 'Process improvements', ticket_refunds: 'Cost optimisation',
    wo_no_material: 'Action suggestions', wo_stale: 'Process improvements',
    unbilled_deliveries: 'Action suggestions', insurance_claims: 'Cost optimisation', underused_vehicles: 'Cost optimisation' };
  const SIG_DEPT = { sales: 'Sales', finance: 'Finance', procurement: 'Procurement', operations: 'Operations', people: 'Admin & HR', production: 'Production', logistics: 'Logistics', it: 'IT & Assets', legal: 'Legal' };
  const SIG_SVG = {
    alerts: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/></svg>',
    fin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16M6 16l4-5 3 3 5-7M15 7h3v3" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    recs: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3zM12 0v1M3 9H2M22 9h-1M5 3l.8.8M19 3l-.8.8" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>'
  };
  const sigOpen = s => s.status === 'Open' || s.status === 'Seen';
  const canSetSig = () => ((window.frappe && frappe.user_roles) || []).some(r => ['CEO', 'System Manager', 'Finance Manager'].includes(r)) || me() === 'info@dmgroupksa.com';
  const toast = m => { try { frappe.show_alert({ message: m, indicator: 'red' }, 7); } catch (e) { console.warn(m); } };
  async function signalsLoad(refresh) { return post('ceo_signals', { action: refresh ? 'refresh' : 'list' }); }
  function signalsTab() {
    const d = S.signals; if (!d) return '';
    const all = d.signals || [], open = all.filter(sigOpen), cnt = k => open.filter(s => s.kind === k).length, rg = g => open.filter(s => s.kind === 'Recommendation' && SIG_GROUP[s.rule] === g).length, fg = g => open.filter(s => s.kind === 'Financial Comment' && SIG_GROUP[s.rule] === g).length;
    const SG = S.sig || (S.sig = { kind: '', dept: '', handled: false, n: 30 });
    const sw = canAuto() ? '<div class="cc-seg aa-switch" role="tablist" aria-label="' + esc(t('Signals')) + '">' + [['list', 'Signals', open.length], ['auto', 'Auto-assign', AA.data ? AA.data.types.filter(x => x.users.length).length : null]].map(([k, l, c]) => '<button type="button" role="tab" data-sig-view="' + k + '" data-fk="sigview:' + k + '" aria-selected="' + ((SG.view || 'list') === k) + '">' + t(l) + (c != null ? ' <b>' + n0(c) + '</b>' : '') + '</button>').join('') + '</div>' : '';
    if (sw && SG.view === 'auto') return sw + aaPage();
    const pill3 = (icon, title, rows, foot) => '<section class="cc-pillar"><span class="cc-pillar-i">' + SIG_SVG[icon] + '</span><h3>' + esc(t(title)) + '</h3><div class="cc-pillar-l">' + rows.join('') + '</div>' + (foot || '') + '</section>';
    const prow = (label, n, attrs) => '<button type="button" class="cc-pillar-r" ' + attrs + '><span>' + esc(t(label)) + '</span>' + (n == null ? icon('open') : '<b>' + n0(n) + '</b>') + '</button>';
    let h = '<div class="cc-pillars">'
      + pill3('fin', 'Financial Comments', [prow('Profitability', fg('Profitability'), 'data-sig-kind="Financial Comment"'), prow('Growth', fg('Growth'), 'data-sig-kind="Financial Comment"'), prow('Cash & balance sheet', fg('Cash & balance sheet'), 'data-sig-kind="Financial Comment"')])
      + pill3('alerts', 'Predictive Alerts', [prow('Risks', cnt('Risk'), 'data-sig-kind="Risk"'), prow('Opportunities', cnt('Opportunity'), 'data-sig-kind="Opportunity"'), prow('Anomalies', cnt('Anomaly'), 'data-sig-kind="Anomaly"')])
      + pill3('recs', 'Recommendations', [prow('Action suggestions', rg('Action suggestions'), 'data-sig-kind="Recommendation"'), prow('Process improvements', rg('Process improvements'), 'data-sig-kind="Recommendation"'), prow('Cost optimisation', rg('Cost optimisation'), 'data-sig-kind="Recommendation"')])
      + '</div>';
    const pool = all.filter(s => (SG.handled ? !sigOpen(s) : sigOpen(s)) && (!SG.kind || s.kind === SG.kind) && (!SG.dept || s.department === SG.dept));
    const deptsIn = [...new Set(all.filter(sigOpen).map(s => s.department).filter(Boolean))];
    const bar = '<div class="cc-qbar"><div class="cc-chips" role="group" aria-label="' + esc(t('Signal type')) + '"><button type="button" data-sig-kind="" aria-pressed="' + !SG.kind + '">' + t('All') + ' <b>' + n0(open.length) + '</b></button>'
      + SIG_KINDS.map(([k, l]) => '<button type="button" data-sig-kind="' + k + '" aria-pressed="' + (SG.kind === k) + '">' + t(l) + ' <b>' + n0(cnt(k)) + '</b></button>').join('') + '</div>'
      + '<div class="cc-qtools"><label><span class="sr-only">' + t('Department') + '</span><select class="cc-input" data-sig-dept><option value="">' + t('All departments') + '</option>' + deptsIn.map(k => '<option value="' + esc(k) + '"' + (SG.dept === k ? ' selected' : '') + '>' + esc(t(SIG_DEPT[k] || k)) + '</option>').join('') + '</select></label>'
      + '<button type="button" class="cc-btn sm ghost" data-sig-handled="1" aria-pressed="' + SG.handled + '">' + t(SG.handled ? 'Show open' : 'Show handled (30 days)') + '</button></div></div>';
    const list = pool.length ? '<div class="cc-sigs">' + pool.slice(0, SG.n).map(sigCard).join('') + '</div>' + (pool.length > SG.n ? '<p class="cc-center"><button class="cc-btn" data-sig-more="1">' + t('Show more') + ' (' + n0(pool.length - SG.n) + ')</button></p>' : '')
      : stateBox('', SG.handled ? 'Nothing handled in the last 30 days' : 'No open signals for this filter', '');
    const errs = Object.keys(d.errors || {});
    const foot = '<p class="cc-basis">' + esc(t('Rule-based, no AI: each signal shows the rule and the numbers behind it. Calculated at')) + ' ' + esc(String(d.last_run || '').slice(0, 16)) + ' · ' + esc(t('recalculated every 15 minutes'))
      + ' <button type="button" class="cc-link" data-sig-refresh="1"' + (S.sigBusy ? ' disabled' : '') + '>' + t(S.sigBusy ? 'Recalculating…' : 'Recalculate now') + '</button>' + (errs.length ? ' · <span class="cc-neg">' + n0(errs.length) + ' ' + t('rules could not run') + ': ' + esc(errs.join(', ')) + '</span>' : '') + '</p>';
    return sw + h + panel(t('Signals'), bar + list, n0(pool.length)) + foot;
  }
  function sigCard(s) {
    const k = (s.kind || '').toLowerCase().replace(/\s+/g, '-'), subj = s.subject_doctype && s.subject_name ? '<a class="cc-link" href="' + esc(anSlug(s.subject_doctype) + '/' + encodeURIComponent(s.subject_name)) + '">' + esc(t('Open') + ' ' + s.subject_doctype) + icon('open') + '</a>' : '';
    const btn = (st, label) => '<button type="button" class="cc-btn sm' + (st === 'Dismissed' ? ' ghost' : '') + '" data-sig-set="' + esc(s.name + '|' + st) + '">' + t(label) + '</button>';
    const assign = canSetSig() && sigOpen(s) && SIG_ASSIGNABLE.includes(s.kind) ? '<button type="button" class="cc-btn sm primary" data-sig-assign="' + esc(s.name) + '" data-fk="sigas:' + esc(s.name) + '">' + t('Assign') + '</button><button type="button" class="cc-btn sm" data-sig-justify="' + esc(s.name) + '" data-fk="sigjs:' + esc(s.name) + '">' + t('Justify') + '</button>' : '';
    const acts = canSetSig() ? assign + (sigOpen(s) ? (s.status === 'Open' ? btn('Seen', 'Mark seen') : '') + btn('Actioned', 'Actioned') + btn('Dismissed', 'Dismiss') : btn('Open', 'Reopen')) : '';
    return '<article class="cc-sig k-' + esc(k) + '"><div class="cc-sig-h"><span class="cc-sig-k">' + esc(t(s.kind)) + '</span>' + (SIG_GROUP[s.rule] ? '<span class="muted">' + esc(t(SIG_GROUP[s.rule])) + '</span>' : '')
      + '<span class="muted">' + esc(t(SIG_DEPT[s.department] || s.department || '')) + '</span>' + (s.status !== 'Open' ? pill(s.status, s.status === 'Actioned' ? 'good' : 'muted') : '') + '<span class="cc-sig-s" title="' + esc(t('Score: urgency or value, 0–100')) + '"><span class="cc-att-b"><i style="width:' + Math.max(4, Math.min(100, s.score || 0)) + '%"></i></span><b>' + n0(s.score) + '</b></span></div>'
      + '<h4>' + esc(s.title) + '</h4><p class="cc-sig-why"><b>' + t('Why') + ':</b> ' + esc(s.explanation || '') + '</p>'
      + (s.action_hint ? '<p class="cc-sig-do"><b>' + t('Suggested') + ':</b> ' + esc(s.action_hint) + (s.owner_hint ? ' <span class="muted">· ' + t('Who') + ': ' + esc(s.owner_hint) + '</span>' : '') + '</p>' : '')
      + sigAssigned(s) + sigDone(s)
      + '<div class="cc-sig-f"><span class="muted">' + esc(t('First seen') + ' ' + String(s.first_seen || '').slice(0, 10)) + (s.status_by && !sigOpen(s) ? ' · ' + esc(s.status_by) : '') + '</span>' + subj + '<span class="cc-sig-b">' + acts + '</span></div></article>';
  }
  /* what was done: the note the assignee (or the CEO) wrote when marking it Actioned */
  function sigDone(s) {
    if (s.status !== 'Actioned' || !s.status_note || /^Back:/.test(s.status_note)) return '';
    return '<p class="cc-sig-done">' + icon('check') + '<span>' + t('Actioned by') + ' <b>' + esc(s.status_by_name || s.status_by || '') + '</b> · <bdi>' + esc(String(s.status_on || '').slice(0, 16).replace('T', ' ')) + '</bdi> — <q>' + esc(s.status_note) + '</q></span></p>';
  }
  /* who the signal was sent to (latest first), from the comments the Assign popup (or auto-assign) leaves on the CEO Signal */
  function sigAssigned(s) {
    const xs = (s.assignments || []).slice().reverse(); if (!xs.length) return '';
    const when = v => String(v || '').slice(0, 16).replace('T', ' ');
    return '<ul class="cc-sig-as">' + xs.slice(0, 3).map((a, i) => '<li' + (i ? ' class="muted"' : '') + '>' + icon('check') + '<span>' + t(a.type === 'justify' ? 'Justification requested from' : a.auto ? 'Auto-assigned to' : 'Assigned to') + ' <b>' + esc(a.to) + '</b> · <bdi>' + esc(when(a.on)) + '</bdi>'
      + (a.note ? ' — <q>' + esc(a.note) + '</q>' : '') + '</span></li>').join('') + (xs.length > 3 ? '<li class="muted">… ' + n0(xs.length - 3) + ' ' + t('earlier') + '</li>' : '') + '</ul>';
  }
  async function sigClick(d, el) {
    const SG = S.sig || (S.sig = { kind: '', dept: '', handled: false, n: 30 });
    if (d.sigKind !== undefined) { SG.kind = SG.kind === d.sigKind ? '' : d.sigKind; SG.n = 30; if (S.tab !== 'signals') switchTab('signals'); else render(); return true; }
    if (d.sigHandled) { SG.handled = !SG.handled; SG.n = 30; render(); return true; }
    if (d.sigMore) { SG.n = SG.n + 30; render(); return true; }
    if (d.sigRefresh) { if (S.sigBusy) return true; S.sigBusy = true; render(); try { const r = await signalsLoad(true); r._key = key(); S.signals = r; } catch (e) { toast(t('Could not recalculate:') + ' ' + e.message); } S.sigBusy = false; render(); return true; }
    if (d.sigSet) {
      const p = d.sigSet.split('|'), s = (S.signals.signals || []).find(x => x.name === p[0]); if (!s) return true;
      const prev = s.status; s.status = p[1]; s.status_by = me(); s.status_on = new Date().toISOString(); render();
      try { await post('ceo_signals', { action: 'set_status', name: p[0], status: p[1] }); } catch (e) { s.status = prev; render(); toast(t('Could not update:') + ' ' + e.message); }
      return true;
    }
    return false;
  }
  /* ───────── Assign a signal: a picture of the card and the CEO's note go to an employee in Durar Messenger ─────────
     Sent through the durar_messenger Server Script as the signed-in user (the CEO's own account), with the same calls as the
     Messenger block: conversations.direct → files.ticket → upload the PNG → messages.send with the note as the picture's caption. */
  Object.assign(AR, { 'Assign': 'إسناد', 'Assign to employees': 'إسناد إلى موظفين', 'Employee': 'الموظف', 'Search name, department or designation': 'ابحث بالاسم أو القسم أو المسمى',
    'Note (optional)': 'ملاحظة (اختيارية)', 'Send': 'إرسال', 'Sending…': 'جارٍ الإرسال…', 'Choose an employee': 'اختر موظفًا', 'Loading employees…': 'جارٍ تحميل الموظفين…',
    'No employee matches': 'لا يوجد موظف مطابق', 'Could not load employees:': 'تعذر تحميل الموظفين:', 'Could not send:': 'تعذر الإرسال:', 'Sent to': 'أُرسل إلى',
    'in Durar Messenger.': 'في مراسلة درر.', 'Sent from your own Durar Messenger account as a picture of this signal, with your note below it.': 'يُرسل من حسابك في مراسلة درر كصورة لهذا المؤشر، وملاحظتك أسفلها.',
    'Assigned to you by': 'أسنده إليك', 'Please follow up and update me.': 'يرجى المتابعة وإبلاغي بالمستجدات.', 'Open in ERP': 'فتح في النظام', 'Upload failed.': 'فشل الرفع.',
    'Suggested action': 'الإجراء المقترح', 'Request justification': 'طلب تبرير', 'Justify': 'تبرير', 'Justification requested from': 'طُلب التبرير من', 'Justification requested by': 'طلب التبرير',
    'Message (optional)': 'الرسالة (اختيارية)', 'Added to their ToDo list.': 'وأُضيف إلى قائمة مهامه.', 'The message was sent, but the ToDo could not be added:': 'أُرسلت الرسالة، لكن تعذرت إضافة المهمة:',
    'It is also added to their ERP ToDo list.': 'ويُضاف أيضًا إلى قائمة مهامه في النظام.', 'Please reply with the reason for this and what you will do about it.': 'يرجى الرد بالسبب وما ستفعله حياله.', 'Assigned to': 'أُسند إلى', 'earlier': 'سابقة', 'You are signed in as': 'أنت مسجل الدخول باسم',
    'which is not linked to an active Employee in ERP. Messages are sent from the signed-in account: sign in as info@dmgroupksa.com (the CEO) to assign, or link this user to an Employee record.': 'وهو غير مرتبط بموظف نشط في النظام. تُرسل الرسائل من الحساب المسجل: سجّل الدخول باسم info@dmgroupksa.com (الرئيس التنفيذي) للإسناد، أو اربط هذا المستخدم بسجل موظف.', 'First seen': 'أول ظهور', 'Score': 'الدرجة', 'Picture that will be sent': 'الصورة التي سترسل',
    'Employees': 'الموظفون', 'chosen': 'مختار', '(choose one or more)': '(اختر واحدًا أو أكثر)', 'Chosen employees': 'الموظفون المختارون', 'Remove': 'إزالة', 'Send to': 'إرسال إلى',
    'Not sent to:': 'لم يُرسل إلى:', 'Try the others again': 'أعد المحاولة للباقين', 'Each employee gets their own direct message.': 'يصل كل موظف رسالة مباشرة خاصة به.',
    'Your ERP session has changed. Reload the page and try again.': 'تغيرت جلسة النظام. أعد تحميل الصفحة وحاول مرة أخرى.', 'Production': 'الإنتاج', 'Sent as text, without the picture, to': 'أُرسل نصًا دون الصورة إلى', 'Durar Messenger allows 60 picture uploads an hour and that limit was reached. The signal, the reason and the suggested action are in the message.': 'تسمح مراسلة درر برفع 60 صورة في الساعة وقد بلغ هذا الحد. المؤشر وسببه والإجراء المقترح موجودة في الرسالة.', 'Logistics': 'اللوجستيات', 'Admin & HR': 'الإدارة والموارد البشرية' });
  const SIG_ASSIGNABLE = ['Risk', 'Opportunity', 'Anomaly', 'Recommendation', 'Financial Comment'];
  /* users: the chosen employees, in the order they were picked; sent: user → name of those already messaged in this popup, so a
     retry after a partial failure only goes to the rest; failed: user → reason */
  const SA = { open: null, q: '', users: [], note: '', busy: false, done: '', error: '', people: null, loadErr: '', png: '', blob: null, clientId: '', sent: {}, failed: {} };
  const SIG_INK = { risk: ['#c0392b', '#a8321f'], opportunity: ['#18794e', '#17714a'], anomaly: ['#b7791f', '#7d5200'], recommendation: ['#2b4fc1', '#1d3a9f'], 'financial comment': ['#0f766e', '#0b5e58'] };
  const msgr = (operation, data) => post('durar_messenger', { operation, data: JSON.stringify(data || {}) });
  /* The signal card drawn on a canvas (light theme, whatever the ERP theme), so the employee sees what the CEO saw. */
  function sigPicture(s) {
    const W = 600, P = 2, rtl = S.lang === 'ar', font = rtl ? "'IBM Plex Sans Arabic', 'IBM Plex Sans', 'Segoe UI', Tahoma, Arial, sans-serif" : "'IBM Plex Sans', 'Segoe UI', Arial, sans-serif";
    const c = document.createElement('canvas'); c.width = W * P; c.height = 1800 * P;
    const x = c.getContext('2d'); x.scale(P, P); x.direction = rtl ? 'rtl' : 'ltr'; x.textBaseline = 'alphabetic';
    const k = (s.kind || '').toLowerCase(), ink = SIG_INK[k] || SIG_INK.recommendation;
    const L = 56, R = W - 44, w = R - L, X = rtl ? R : L, Xend = rtl ? L : R;
    /* each line takes its own direction, so English text keeps its punctuation in the Arabic layout */
    const put = (l, px, py) => { x.direction = /[؀-ۿ]/.test(l) ? 'rtl' : 'ltr'; x.fillText(l, px, py); };
    const set = (size, weight, color) => { x.font = (weight || 400) + ' ' + size + 'px ' + font; x.fillStyle = color || '#16202e'; };
    const lines = (text, max, limit) => {
      const out = [];
      for (const para of String(text || '').split(/\n/)) {
        let line = '';
        for (let word of para.split(/\s+/).filter(Boolean)) {
          const test = line ? line + ' ' + word : word;
          if (x.measureText(test).width <= max) { line = test; continue; }
          if (line) out.push(line); line = '';
          while (x.measureText(word).width > max) { let i = word.length - 1; while (i > 1 && x.measureText(word.slice(0, i)).width > max) i--; out.push(word.slice(0, i)); word = word.slice(i); }
          line = word;
        }
        if (line) out.push(line);
      }
      if (out.length > limit) { out.length = limit; out[limit - 1] = out[limit - 1].replace(/\s*\S*$/, '') + ' …'; }
      return out;
    };
    let y = 66;
    x.textAlign = rtl ? 'right' : 'left';
    /* header: kind · group · department, score on the other side */
    set(14, 600, ink[1]); const kind = t(s.kind || '').toUpperCase(); x.fillText(kind, X, y);
    const kw = x.measureText(kind).width;
    set(14, 400, '#5f6d82');
    const meta = [SIG_GROUP[s.rule] ? t(SIG_GROUP[s.rule]) : '', t(SIG_DEPT[s.department] || s.department || '')].filter(Boolean).join('  ·  ');
    if (meta) x.fillText('  ·  ' + meta, rtl ? X - kw : X + kw, y);
    if (s.score != null) {
      const score = Math.max(0, Math.min(100, Number(s.score) || 0)), bw = 60;
      set(14, 600, '#16202e'); x.textAlign = rtl ? 'left' : 'right'; x.fillText(n0(s.score), Xend, y);
      const sw = x.measureText(n0(s.score)).width + 10, bx = rtl ? Xend + sw : Xend - sw - bw;
      x.fillStyle = '#dde2e9'; x.fillRect(bx, y - 10, bw, 7); x.fillStyle = ink[0]; x.fillRect(rtl ? bx + bw - bw * score / 100 : bx, y - 10, bw * score / 100, 7);
      set(12, 400, '#5f6d82'); x.fillText(t('Score'), rtl ? bx + bw + 8 : bx - 8, y); }
    x.textAlign = rtl ? 'right' : 'left';
    /* title */
    y += 46; set(26, 600, '#16202e');
    for (const l of lines(s.title, w, 5)) { put(l, X, y); y += 34; }
    const section = (label, text, limit) => {
      if (!text) return;
      y += 16; set(12.5, 600, '#5f6d82'); x.fillText(t(label).toUpperCase(), X, y); y += 27;
      set(18, 400, '#47556a'); for (const l of lines(text, w, limit)) { put(l, X, y); y += 26; }
    };
    section('Why', s.explanation, 12);
    section('Suggested action', (s.action_hint || '') + (s.owner_hint ? '\n' + t('Who') + ': ' + s.owner_hint : ''), 8);
    /* footer */
    y += 22; x.fillStyle = '#dde2e9'; x.fillRect(L, y, w, 1); y += 30;
    const left = [s.first_seen ? t('First seen') + ' ' + String(s.first_seen).slice(0, 10) : '', s.subject_doctype && s.subject_name ? s.subject_doctype + ': ' + s.subject_name : ''].filter(Boolean).join('  ·  ');
    set(14, 400, '#5f6d82'); for (const l of lines(left, w, 2)) { put(l, X, y); y += 22; }
    set(14, 600, '#0f2147'); put(lines('DM Group · ' + t('CEO Command Centre') + ' · ' + today(), w, 1)[0], X, y + 4);
    const H = y + 44;
    /* card behind the content: drawn last, beneath it */
    x.globalCompositeOperation = 'destination-over';
    const r = 14, cx = 20, cy = 20, cw = W - 40, ch = H - 40;
    x.fillStyle = ink[0]; x.beginPath(); x.roundRect ? x.roundRect(rtl ? cx + cw - 14 : cx, cy, 14, ch, [r]) : x.rect(rtl ? cx + cw - 14 : cx, cy, 14, ch); x.fill();
    x.fillStyle = '#ffffff'; x.beginPath(); x.roundRect ? x.roundRect(cx + (rtl ? 0 : 6), cy, cw - 6, ch, rtl ? [r, 0, 0, r] : [0, r, r, 0]) : x.rect(cx + (rtl ? 0 : 6), cy, cw - 6, ch); x.fill();
    x.fillStyle = '#eef1f5'; x.fillRect(0, 0, W, H);
    const out = document.createElement('canvas'); out.width = W * P; out.height = H * P;
    out.getContext('2d').drawImage(c, 0, 0, W * P, H * P, 0, 0, W * P, H * P);
    return out;
  }
  /* What the popup sends: the signal, with what the message and the record on it need. */
  function saSubject() {
    if (!SA.open) return null;
    const s = ((S.signals && S.signals.signals) || []).find(x => x.name === SA.open); if (!s) return null;
    return { card: s, holder: s, doctype: 'CEO Signal', name: s.name, head: t(s.kind) + ' · ' + s.title, file: (s.kind || 'Signal') + ' - ' + s.title, line: t(s.kind) + ': ' + s.title,
      link: s.subject_doctype && s.subject_name ? [s.subject_doctype, s.subject_name] : null };
  }
  function saOpen(name, mode) {
    SA.open = name; SA.mode = mode || 'assign';
    const sub = saSubject(); if (!sub) { SA.open = null; return; }
    SA.todo = ''; SA.q = ''; SA.users = []; SA.sent = {}; SA.failed = {}; SA.textOnly = []; SA.firstMsg = ''; SA.note = ''; SA.busy = false; SA.done = ''; SA.error = ''; SA.blob = null; SA.png = '';
    SA.clientId = 'ceosig' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    SA.returnFocus = (SA.mode === 'justify' ? 'sigjs:' : 'sigas:') + name;
    try { const cv = sigPicture(sub.card); SA.png = cv.toDataURL('image/png'); cv.toBlob(b => { if (SA.open === name) SA.blob = b; }, 'image/png'); } catch (e) { SA.error = e.message || String(e); }
    render(); setTimeout(() => focusFk('saq'), 0);
    if (!SA.people) {
      SA.loadErr = '';
      msgr('directory').then(r => {
        const mine = me();
        SA.people = ((r && r.people) || []).filter(p => p.user && p.user !== mine).sort((a, b) => String(a.name).localeCompare(String(b.name)));
      }).catch(e => { SA.loadErr = e.message || String(e); }).then(() => { if (SA.open && !disposed) render(); });
    }
  }
  function saClose() { if (SA.busy) return; const back = SA.returnFocus; SA.open = null; render(); if (back) focusFk(back); }
  const saHay = p => (p.name + ' ' + (p.designation || '') + ' ' + (p.department || '') + ' ' + p.user).toLowerCase();
  function saModal() {
    const sub = saSubject(); if (!sub) return '';
    const justify = SA.mode === 'justify';
    const head = '<header class="sa-head"><div><h3 id="sa-t">' + t(justify ? 'Request justification' : 'Assign to employees') + '</h3><p class="muted">' + esc(sub.head) + '</p></div><button type="button" class="cc-close" data-sa-close="1" data-fk="saclose" aria-label="' + t('Close') + '"' + (SA.busy ? ' disabled' : '') + '>' + icon('x') + '</button></header>';
    const pic = SA.png ? '<img class="sa-pic" src="' + SA.png + '" alt="' + esc(t('Picture that will be sent')) + '">' : '';
    const failedRows = () => Object.keys(SA.failed).map(u => '<li><b>' + esc(saName(u)) + '</b>: ' + esc(SA.failed[u]) + '</li>').join('');
    if (SA.done) return '<div class="cc-backdrop ap-modal-bg"></div><div class="ap-modal sa-modal" role="dialog" aria-modal="true" aria-labelledby="sa-t">' + head
      + '<p class="sa-ok" role="status">' + icon('check') + '<span>' + t('Sent to') + ' <b>' + esc(SA.done) + '</b> ' + t('in Durar Messenger.') + (SA.todo === 'ok' ? ' ' + t('Added to their ToDo list.') : '') + '</span></p>'
      + (SA.todo && SA.todo !== 'ok' ? '<p class="cc-neg" role="alert">' + t('The message was sent, but the ToDo could not be added:') + ' ' + esc(SA.todo) + '</p>' : '')
      + ((SA.textOnly || []).length ? '<p class="cc-note warn" role="status">' + t('Sent as text, without the picture, to') + ' <b>' + esc(SA.textOnly.map(saName).join(', ')) + '</b>: ' + t('Durar Messenger allows 60 picture uploads an hour and that limit was reached. The signal, the reason and the suggested action are in the message.') + '</p>' : '')
      + (Object.keys(SA.failed).length ? '<div class="cc-neg sa-fail" role="alert">' + t('Not sent to:') + '<ul>' + failedRows() + '</ul></div>' : '') + pic
      + '<footer>' + (Object.keys(SA.failed).length ? '<button type="button" class="cc-btn" data-sa-retry="1" data-fk="saretry"' + (SA.busy ? ' disabled' : '') + '>' + t(SA.busy ? 'Sending…' : 'Try the others again') + '</button>' : '') + '<button type="button" class="cc-btn primary" data-sa-close="1" data-fk="sadone"' + (SA.busy ? ' disabled' : '') + '>' + t('Done') + '</button></footer></div>';
    const q = SA.q.toLowerCase();
    let people;
    if (SA.loadErr) people = '<p class="cc-neg" role="alert">' + (/active employees/i.test(SA.loadErr)
      ? t('You are signed in as') + ' <b data-raw>' + esc(me()) + '</b>, ' + t('which is not linked to an active Employee in ERP. Messages are sent from the signed-in account: sign in as info@dmgroupksa.com (the CEO) to assign, or link this user to an Employee record.').replace('info@dmgroupksa.com', '<b data-raw>info@dmgroupksa.com</b>')
      : t('Could not load employees:') + ' ' + esc(SA.loadErr)) + '</p>';
    else if (!SA.people) people = '<p class="muted" role="status">' + t('Loading employees…') + '</p>';
    else people = '<div class="sa-people" role="listbox" aria-multiselectable="true" aria-label="' + esc(t('Employees')) + '">' + SA.people.map(p => {
      const ini = String(p.name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase(), on = SA.users.includes(p.user);
      return '<button type="button" role="option" class="sa-p" data-sa-user="' + esc(p.user) + '" data-fk="sau:' + esc(p.user) + '" data-hay="' + esc(saHay(p)) + '" aria-selected="' + on + '"' + (q && !saHay(p).includes(q) ? ' hidden' : '')
        + (SA.busy ? ' disabled' : '') + '><span class="sa-av" aria-hidden="true">' + esc(ini) + '</span><span class="sa-pn"><b>' + esc(p.name) + '</b><small>' + esc([p.designation, p.department].filter(Boolean).join(' · ')) + '</small></span>' + (on ? icon('check') : '') + '</button>';
    }).join('') + '<p class="muted sa-none"' + (SA.people.some(p => !q || saHay(p).includes(q)) ? ' hidden' : '') + '>' + t('No employee matches') + '</p></div>';
    const chosen = SA.people ? SA.users.filter(u => SA.people.some(p => p.user === u)) : [];
    /* the chosen employees as removable chips, so the CEO sees everyone who will get it while the list is filtered */
    const chips = chosen.length ? '<div class="sa-chosen" role="group" aria-label="' + esc(t('Chosen employees')) + '">' + chosen.map(u => '<button type="button" class="sa-chip" data-sa-user="' + esc(u) + '" data-fk="sac:' + esc(u) + '"' + (SA.busy ? ' disabled' : '') + ' aria-label="' + esc(t('Remove') + ' ' + saName(u)) + '">' + esc(saName(u)) + (SA.sent[u] ? ' ' + icon('check') : '') + '<span aria-hidden="true">×</span></button>').join('') + '</div>' : '';
    const sendLabel = SA.busy ? t('Sending…') : chosen.length > 1 ? t('Send to') + ' ' + n0(chosen.length) : t('Send');
    return '<div class="cc-backdrop ap-modal-bg"></div><div class="ap-modal sa-modal" role="dialog" aria-modal="true" aria-labelledby="sa-t">' + head + pic
      + '<label class="ap-reason-box"><span>' + t('Employees') + (chosen.length ? ': <b>' + n0(chosen.length) + ' ' + t('chosen') + '</b>' : ' <span class="muted">' + t('(choose one or more)') + '</span>') + '</span><input type="search" class="cc-input" data-sa-q data-fk="saq" autocomplete="off" placeholder="' + esc(t('Search name, department or designation')) + '" value="' + esc(SA.q) + '"' + (SA.busy ? ' disabled' : '') + '></label>' + chips + people
      + '<label class="ap-reason-box">' + t(justify ? 'Message (optional)' : 'Note (optional)') + '<textarea data-sa-note data-fk="sanote" rows="3" maxlength="1500"' + (SA.busy ? ' disabled' : '') + '>' + esc(SA.note) + '</textarea></label>'
      + (SA.error ? '<p class="cc-neg" role="alert">' + t('Could not send:') + ' ' + esc(SA.error) + '</p>' : '')
      + (Object.keys(SA.failed).length && !SA.error ? '<div class="cc-neg sa-fail" role="alert">' + t('Not sent to:') + '<ul>' + failedRows() + '</ul></div>' : '')
      + '<p class="cc-basis">' + t('Sent from your own Durar Messenger account as a picture of this signal, with your note below it.') + ' ' + t('Each employee gets their own direct message.')
      + ' ' + t(justify ? 'It asks for the reason and what they will do. Nothing is added to their ToDo list.' : 'It is also added to their ERP ToDo list.') + '</p>'
      + '<footer><button type="button" class="cc-btn" data-sa-close="1" data-fk="sacancel"' + (SA.busy ? ' disabled' : '') + '>' + t('Cancel') + '</button><button type="button" class="cc-btn primary" data-sa-send="1" data-fk="sasend"' + (SA.busy || !chosen.length || !SA.png ? ' disabled' : '') + '>' + esc(sendLabel) + '</button></footer></div>';
  }
  function saFilter() {
    const q = SA.q.toLowerCase(); let any = false;
    host.querySelectorAll('.sa-p').forEach(b => { const hit = !q || b.dataset.hay.includes(q); b.hidden = !hit; any = any || hit; });
    const none = host.querySelector('.sa-none'); if (none) none.hidden = any;
  }
  function saCaption(sub) {
    const who = (frappe.session && (frappe.session.user_fullname || frappe.session.user)) || '';
    const ask = SA.mode === 'justify'
      ? [t('Justification requested by') + ' ' + who + ' · ' + sub.line, t('Please reply with the reason for this and what you will do about it.')]
      : [t('Assigned to you by') + ' ' + who + ' · ' + sub.line, t('Please follow up and update me.')];
    /* no ERP link: the CEO asked that employees get only the signal and the request */
    return [SA.note, (SA.note ? '\n' : '') + ask[0], ask[1]].filter(Boolean).join('\n').slice(0, 3900);
  }
  /* One direct message per chosen employee (the panel has no "send to many"), one after the other so a failure names the person.
     Those already reached in this popup are skipped on a retry; each keeps its own clientId, so a repeated request is not doubled. */
  /* The panel allows 60 uploads per person an hour, and an uploaded file belongs to one chat. So the picture is uploaded once,
     for the first employee; everyone else gets that message forwarded (the panel copies the file, no new upload). When the limit
     is reached anyway, the signal still goes out as text (title, why, suggested action), and the popup says so. */
  async function saUpload(sub, blob, conversationId) {
    const ticket = await msgr('files.ticket', { conversationId });
    let res;
    try {
      res = await fetch(ticket.url, { method: 'POST', mode: 'cors', credentials: 'omit', signal: controller.signal, body: blob,
        headers: { 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent(String(sub.file).replace(/[^\w؀-ۿ -]+/g, ' ').trim().slice(0, 80) + '.png') } });
    } catch (e) { if (e && e.name === 'AbortError') throw e; throw new Error(t('Upload failed.')); }
    const up = await res.json().catch(() => ({}));
    if (!res.ok || !up.file || !up.file.id) { const err = new Error(up.error || t('Upload failed.')); err.status = res.status; throw err; }
    return up.file.id;
  }
  const saLimited = e => !!e && (e.status === 429 || /too many upload/i.test(e.message || ''));
  function saText(sub) {
    const s = sub.card;
    return (saCaption(sub) + '\n\n' + t('Why') + ': ' + (s.explanation || '') + (s.action_hint ? '\n' + t('Suggested action') + ': ' + s.action_hint : '')).slice(0, 3900);
  }
  async function saSendOne(sub, blob, u) {
    const { conversation } = await msgr('conversations.direct', { user: u });
    const cid = SA.clientId + '-' + SA.users.indexOf(u);
    if (SA.firstMsg) {
      try { await msgr('messages.send', { conversationId: conversation.id, clientId: cid, forwardOf: SA.firstMsg }); return 'pic'; }
      catch (e) { if (e && e.name === 'AbortError') throw e; /* the first message is gone: upload for this person instead */ }
    }
    let fileId;
    try { fileId = await saUpload(sub, blob, conversation.id); }
    catch (e) {
      if (!saLimited(e)) throw e;
      await msgr('messages.send', { conversationId: conversation.id, clientId: cid, body: saText(sub) });
      return 'text';
    }
    const r = await msgr('messages.send', { conversationId: conversation.id, clientId: cid, body: saCaption(sub), fileId });
    if (r && r.message && r.message.id) SA.firstMsg = r.message.id;
    return 'pic';
  }
  async function saSend() {
    const sub = saSubject(); if (!sub || SA.busy) return;
    const box = host.querySelector('[data-sa-note]'); if (box) SA.note = box.value.trim().slice(0, 1500);
    const targets = SA.users.filter(u => !SA.sent[u] && (SA.people || []).some(p => p.user === u)); if (!targets.length) return;
    SA.busy = true; SA.error = ''; render();
    const justify = SA.mode === 'justify', newly = [];
    let blob = SA.blob;
    try { blob = blob || await new Promise((ok, no) => { try { const cv = sigPicture(sub.card); cv.toBlob(b => (b ? ok(b) : no(new Error(t('Upload failed.')))), 'image/png'); } catch (e) { no(e); } }); }
    catch (e) { SA.error = e.message || String(e); SA.busy = false; render(); return; }
    for (const u of targets) {
      try { const how = await saSendOne(sub, blob, u); SA.sent[u] = saName(u); delete SA.failed[u]; newly.push(u); if (how === 'text') SA.textOnly.push(u); }
      catch (e) { if (disposed || (e && e.name === 'AbortError')) return; SA.failed[u] = e.message || String(e); }
      if (disposed) return;
    }
    if (newly.length) {
      /* Assign also puts it on each employee's ERP ToDo list (the form's "Assigned To"); Justify only asks, so it does not */
      if (!justify) {
        try { await post('frappe.desk.form.assign_to.add', { doctype: sub.doctype, name: sub.name, assign_to: JSON.stringify(newly), description: esc(saCaption(sub)).replace(/\n/g, '<br>'), priority: 'High' }); if (!SA.todo || SA.todo === 'ok') SA.todo = 'ok'; }
        catch (e) { SA.todo = e.message || String(e); }
      }
      const h = sub.holder, on = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' ');
      for (const u of newly) {
        (h.assignments || (h.assignments = [])).push({ type: justify ? 'justify' : 'assign', to: SA.sent[u], user: u, on, by: me(), note: SA.note });
        /* a record on the document itself, one per person; the message is already delivered, so a failure here is not shown */
        post('frappe.desk.form.utils.add_comment', { reference_doctype: sub.doctype, reference_name: sub.name, content: esc((justify ? 'Justification requested from ' : 'Assigned to ') + SA.sent[u] + ' (' + u + ') in Durar Messenger' + (SA.note ? ': ' + SA.note : '')), comment_email: me(), comment_by: (frappe.session && frappe.session.user_fullname) || me() }).catch(() => {});
      }
    }
    const reached = SA.users.filter(u => SA.sent[u]).map(u => SA.sent[u]);
    if (reached.length) SA.done = reached.join(', ');
    else if (targets.length === 1) { SA.error = SA.failed[targets[0]]; SA.failed = {}; }   // one person: the reason, as before
    SA.busy = false; render();
  }
  function saName(u) { const p = (SA.people || []).find(x => x.user === u); return p ? p.name : u; }
  function saClick(d) {
    if (d.sigAssign) { saOpen(d.sigAssign, 'assign'); return true; }
    if (d.sigJustify) { saOpen(d.sigJustify, 'justify'); return true; }
    if (!SA.open) return false;
    if (d.saClose) { saClose(); return true; }
    if (d.saUser) {
      if (!SA.busy && !SA.sent[d.saUser]) {
        SA.note = host.querySelector('[data-sa-note]')?.value ?? SA.note;
        SA.users = SA.users.includes(d.saUser) ? SA.users.filter(u => u !== d.saUser) : SA.users.concat(d.saUser);
        delete SA.failed[d.saUser]; SA.error = ''; render();
      }
      return true;
    }
    if (d.saSend || d.saRetry) { saSend(); return true; }
    return false;
  }
  /* ───────── Auto-assign (CEO): which employees each type of signal goes to without asking ─────────
     ceo_signals action=auto_rules (every type, who gets it, open signals now, active employees) and action=set_auto (rules, users),
     stored in DocType "CEO Signal Auto Assign". After each run (every 15 minutes) every open signal of a type gets an ERP ToDo for its
     employees, once; saving here assigns the ones already open. Assignees see them in My Sales, where Actioned needs a note. */
  Object.assign(AR, { 'Auto-assign': 'الإسناد التلقائي', 'Auto-assigned to': 'أُسند تلقائيًا إلى', 'Actioned by': 'نُفّذ بواسطة', 'Not assigned': 'غير مُسند', 'Assign': 'إسناد', 'Change': 'تغيير',
    'open now': 'مفتوح الآن', 'types assigned': 'أنواع مُسندة', 'Assign the whole group': 'إسناد المجموعة كلها', 'All BDMs': 'كل مديري تطوير الأعمال', 'Save': 'حفظ', 'Saving…': 'جارٍ الحفظ…',
    'Stop auto-assigning': 'إيقاف الإسناد التلقائي', 'Saved.': 'تم الحفظ.', 'open signals assigned now.': 'مؤشرات مفتوحة أُسندت الآن.', 'Could not save:': 'تعذر الحفظ:', 'Loading…': 'جارٍ التحميل…',
    'Auto-assign:': 'إسناد تلقائي:', 'types': 'أنواع', 'Business Development Managers': 'مديرو تطوير الأعمال', 'Some signals could not be assigned:': 'تعذر إسناد بعض المؤشرات:',
    'Only the CEO or a System Manager can change auto-assignment.': 'لا يغير الإسناد التلقائي إلا الرئيس التنفيذي أو مدير النظام.',
    'Every new signal of a type goes to the employees chosen here as soon as it is detected (checked every 15 minutes); saving also assigns the ones already open. Each employee gets an ERP ToDo and a notification, and sees the signal in My Sales with an Actioned button: they must write what they did, and you see it on the card. Changing a type does not take back signals already assigned.': 'كل مؤشر جديد من نوعٍ ما يُسند إلى الموظفين المختارين هنا فور اكتشافه (يُفحص كل 15 دقيقة)، والحفظ يُسند المفتوح منها الآن. يحصل كل موظف على مهمة في النظام وإشعار، ويرى المؤشر في لوحة مبيعاتي مع زر «تم التنفيذ»: عليه أن يكتب ما فعله، وتراه على البطاقة. تغيير النوع لا يسحب المؤشرات المسندة سابقًا.',
    'Saving assigns the open signals of these types now.': 'الحفظ يُسند المؤشرات المفتوحة من هذه الأنواع الآن.', 'The current choice differs between these types; saving gives them all the same employees.': 'الاختيار الحالي يختلف بين هذه الأنواع؛ الحفظ يمنحها جميعًا الموظفين أنفسهم.' });
  const AA = { data: null, busy: false, err: '', open: null, q: '', users: [], saving: false, error: '', msg: '', warn: '' };
  const canAuto = () => ((window.frappe && frappe.user_roles) || []).some(r => ['CEO', 'System Manager'].includes(r)) || me() === 'info@dmgroupksa.com';
  async function aaLoad() {
    if (AA.busy) return; AA.busy = true; AA.err = ''; render();
    try { AA.data = await post('ceo_signals', { action: 'auto_rules' }); } catch (e) { if (disposed || (e && e.name === 'AbortError')) return; AA.err = e.message || String(e); }
    AA.busy = false; if (!disposed) render();
  }
  const aaPerson = u => ((AA.data && AA.data.people) || []).find(x => x.user === u);
  const aaName = u => { const p = aaPerson(u); return p ? p.name : u; };
  const aaKindLabel = k => (SIG_KINDS.find(x => x[0] === k) || [k, k])[1];
  function aaPage() {
    if (AA.err) return stateBox('error', 'Source unavailable', AA.err) + '<p class="cc-center"><button type="button" class="cc-btn" data-aa-reload="1">' + t('Retry') + '</button></p>';
    if (!AA.data) { if (!AA.busy) setTimeout(aaLoad, 0); return '<p class="muted aa-wait" role="status">' + t('Loading…') + '</p>'; }
    const types = AA.data.types || [], edit = !!AA.data.can_edit, bdms = (AA.data.people || []).filter(p => p.bdm);
    const intro = '<p class="cc-note aa-intro">' + esc(t('Every new signal of a type goes to the employees chosen here as soon as it is detected (checked every 15 minutes); saving also assigns the ones already open. Each employee gets an ERP ToDo and a notification, and sees the signal in My Sales with an Actioned button: they must write what they did, and you see it on the card. Changing a type does not take back signals already assigned.')) + '</p>'
      + (AA.msg ? '<p class="sa-ok aa-msg" role="status">' + icon('check') + '<span>' + esc(AA.msg) + '</span></p>' : '') + (AA.warn ? '<p class="cc-neg" role="alert">' + t('Some signals could not be assigned:') + ' ' + esc(AA.warn) + '</p>' : '')
      + (edit ? '' : '<p class="cc-note warn">' + t('Only the CEO or a System Manager can change auto-assignment.') + '</p>')
      + '<p class="cc-basis aa-sum"><b>' + n0(types.filter(x => x.users.length).length) + '</b> / ' + n0(types.length) + ' ' + t('types assigned') + (bdms.length ? ' · ' + t('Business Development Managers') + ': ' + esc(bdms.map(p => p.name).join(', ')) : '') + '</p>';
    const row = x => '<div class="aa-row"><div class="aa-t"><b>' + esc(x.label) + '</b><small>' + esc(t(SIG_DEPT[x.department] || x.department)) + ' · ' + n0(x.open) + ' ' + t('open now') + '</small></div>'
      + '<div class="aa-who">' + (x.users.length ? x.users.map(u => '<span class="aa-tag' + (aaPerson(u) && aaPerson(u).bdm ? ' bdm' : '') + '">' + esc(aaName(u)) + '</span>').join('') : '<span class="muted">' + t('Not assigned') + '</span>') + '</div>'
      + (edit ? '<button type="button" class="cc-btn sm' + (x.users.length ? '' : ' primary') + '" data-aa-pick="rule:' + esc(x.rule) + '" data-fk="aa:rule:' + esc(x.rule) + '">' + t(x.users.length ? 'Change' : 'Assign') + '</button>' : '') + '</div>';
    const groups = SIG_KINDS.map(([k]) => {
      const xs = types.filter(x => x.kind === k); if (!xs.length) return '';
      const head = edit ? '<button type="button" class="cc-btn sm ghost" data-aa-pick="kind:' + esc(k) + '" data-fk="aa:kind:' + esc(k) + '">' + t('Assign the whole group') + '</button>' : '';
      return '<section class="cc-panel aa-group k-' + esc(k.toLowerCase().replace(/\s+/g, '-')) + '"><header class="aa-gh"><h3>' + esc(t(aaKindLabel(k))) + ' <span class="muted">' + n0(xs.filter(x => x.users.length).length) + '/' + n0(xs.length) + '</span></h3>' + head + '</header><div class="aa-rows">' + xs.map(row).join('') + '</div></section>';
    }).join('');
    return intro + '<div class="aa-groups">' + groups + '</div>';
  }
  /* the picker: one type (rule:x) or every type of a kind (kind:Risk) */
  function aaOpen(key) {
    const types = (AA.data && AA.data.types) || [], p = key.split(':'), rules = p[0] === 'kind' ? types.filter(x => x.kind === p[1]) : types.filter(x => x.rule === p[1]);
    if (!rules.length) return;
    const first = JSON.stringify(rules[0].users), same = rules.every(x => JSON.stringify(x.users) === first);
    AA.open = { key, rules: rules.map(x => x.rule), title: p[0] === 'kind' ? t(aaKindLabel(p[1])) + ' (' + n0(rules.length) + ' ' + t('types') + ')' : rules[0].label, mixed: !same, had: rules.some(x => x.users.length), open: rules.reduce((a, x) => a + (x.open || 0), 0) };
    AA.users = same ? rules[0].users.slice() : []; AA.q = ''; AA.error = ''; AA.saving = false;
    render(); setTimeout(() => focusFk('aaq'), 0);
  }
  function aaClose() { if (AA.saving || !AA.open) return; const back = 'aa:' + AA.open.key; AA.open = null; render(); focusFk(back); }
  const aaHay = p => (p.name + ' ' + (p.designation || '') + ' ' + (p.department || '') + ' ' + p.user + (p.bdm ? ' bdm' : '')).toLowerCase();
  function aaModal() {
    if (!AA.open || !AA.data) return '';
    const o = AA.open, q = AA.q.toLowerCase(), people = (AA.data.people || []).slice().sort((a, b) => (b.bdm - a.bdm) || String(a.name).localeCompare(String(b.name)));
    const bdms = people.filter(p => p.bdm), allB = bdms.length && bdms.every(p => AA.users.includes(p.user));
    const dis = AA.saving ? ' disabled' : '';
    const list = '<div class="sa-people aa-people" role="listbox" aria-multiselectable="true" aria-label="' + esc(t('Employees')) + '">' + people.map(p => {
      const ini = String(p.name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase(), on = AA.users.includes(p.user);
      return '<button type="button" role="option" class="sa-p" data-aa-user="' + esc(p.user) + '" data-fk="aau:' + esc(p.user) + '" data-hay="' + esc(aaHay(p)) + '" aria-selected="' + on + '"' + (q && !aaHay(p).includes(q) ? ' hidden' : '') + dis
        + '><span class="sa-av" aria-hidden="true">' + esc(ini) + '</span><span class="sa-pn"><b>' + esc(p.name) + (p.bdm ? ' <span class="aa-tag bdm">BDM</span>' : '') + '</b><small>' + esc([p.designation, p.department].filter(Boolean).join(' · ')) + '</small></span>' + (on ? icon('check') : '') + '</button>';
    }).join('') + '<p class="muted sa-none"' + (people.some(p => !q || aaHay(p).includes(q)) ? ' hidden' : '') + '>' + t('No employee matches') + '</p></div>';
    const chips = AA.users.length ? '<div class="sa-chosen" role="group" aria-label="' + esc(t('Chosen employees')) + '">' + AA.users.map(u => '<button type="button" class="sa-chip" data-aa-user="' + esc(u) + '" data-fk="aac:' + esc(u) + '"' + dis + ' aria-label="' + esc(t('Remove') + ' ' + aaName(u)) + '">' + esc(aaName(u)) + '<span aria-hidden="true">×</span></button>').join('') + '</div>' : '';
    return '<div class="cc-backdrop ap-modal-bg"></div><div class="ap-modal sa-modal aa-modal" role="dialog" aria-modal="true" aria-labelledby="aa-t">'
      + '<header class="sa-head"><div><h3 id="aa-t">' + t('Auto-assign:') + ' ' + esc(o.title) + '</h3><p class="muted">' + n0(o.open) + ' ' + t('open now') + '</p></div><button type="button" class="cc-close" data-aa-close="1" data-fk="aaclose" aria-label="' + t('Close') + '"' + dis + '>' + icon('x') + '</button></header>'
      + (o.mixed ? '<p class="cc-note warn">' + t('The current choice differs between these types; saving gives them all the same employees.') + '</p>' : '')
      + (bdms.length ? '<p><button type="button" class="cc-btn sm" data-aa-bdm="1" data-fk="aabdm" aria-pressed="' + !!allB + '"' + dis + '>' + (allB ? icon('check') + ' ' : '') + t('All BDMs') + ' <b>' + n0(bdms.length) + '</b></button></p>' : '')
      + '<label class="ap-reason-box"><span>' + t('Employees') + (AA.users.length ? ': <b>' + n0(AA.users.length) + ' ' + t('chosen') + '</b>' : ' <span class="muted">' + t('(choose one or more)') + '</span>') + '</span><input type="search" class="cc-input" data-aa-q data-fk="aaq" autocomplete="off" placeholder="' + esc(t('Search name, department or designation')) + '" value="' + esc(AA.q) + '"' + dis + '></label>'
      + chips + list
      + (AA.error ? '<p class="cc-neg" role="alert">' + t('Could not save:') + ' ' + esc(AA.error) + '</p>' : '')
      + '<p class="cc-basis">' + t('Saving assigns the open signals of these types now.') + '</p>'
      + '<footer><button type="button" class="cc-btn" data-aa-close="1" data-fk="aacancel"' + dis + '>' + t('Cancel') + '</button>'
      + (o.had ? '<button type="button" class="cc-btn" data-aa-clear="1" data-fk="aaclear"' + dis + '>' + t('Stop auto-assigning') + '</button>' : '')
      + '<button type="button" class="cc-btn primary" data-aa-save="1" data-fk="aasave"' + (AA.saving || !AA.users.length ? ' disabled' : '') + '>' + t(AA.saving ? 'Saving…' : 'Save') + '</button></footer></div>';
  }
  function aaFilter() {
    const q = AA.q.toLowerCase(); let any = false;
    host.querySelectorAll('.aa-people .sa-p').forEach(b => { const hit = !q || b.dataset.hay.includes(q); b.hidden = !hit; any = any || hit; });
    const none = host.querySelector('.aa-people .sa-none'); if (none) none.hidden = any;
  }
  async function aaSave(clear) {
    if (!AA.open || AA.saving) return;
    const users = clear ? [] : AA.users.slice(); if (!clear && !users.length) return;
    AA.saving = true; AA.error = ''; render();
    try {
      const r = await post('ceo_signals', { action: 'set_auto', rules: AA.open.rules.join(','), users: JSON.stringify(users) });
      const back = 'aa:' + AA.open.key; AA.data = r; AA.open = null; AA.saving = false;
      AA.msg = t('Saved.') + (r.assigned ? ' ' + n0(r.assigned) + ' ' + t('open signals assigned now.') : ''); AA.warn = (r.errors && r.errors.auto_assign) || '';
      render(); focusFk(back);
      /* the cards show who got them */
      if (r.assigned) signalsLoad(false).then(x => { x._key = key(); S.signals = x; if (!disposed) render(); }).catch(() => {});
    } catch (e) { if (disposed || (e && e.name === 'AbortError')) return; AA.saving = false; AA.error = e.message || String(e); render(); }
  }
  function aaClick(d) {
    if (d.sigView) { const SG = S.sig || (S.sig = { kind: '', dept: '', handled: false, n: 30 }); SG.view = d.sigView; AA.msg = ''; AA.warn = ''; render(); if (d.sigView === 'auto' && !AA.data) aaLoad(); return true; }
    if (d.aaReload) { AA.err = ''; aaLoad(); return true; }
    if (d.aaPick) { aaOpen(d.aaPick); return true; }
    if (!AA.open) return false;
    if (d.aaClose) { aaClose(); return true; }
    if (AA.saving) return true;
    if (d.aaUser) { AA.users = AA.users.includes(d.aaUser) ? AA.users.filter(u => u !== d.aaUser) : AA.users.concat(d.aaUser); AA.error = ''; render(); return true; }
    if (d.aaBdm) { const b = AA.data.people.filter(p => p.bdm).map(p => p.user), all = b.every(u => AA.users.includes(u)); AA.users = all ? AA.users.filter(u => !b.includes(u)) : AA.users.concat(b.filter(u => !AA.users.includes(u))); render(); return true; }
    if (d.aaSave) { aaSave(false); return true; }
    if (d.aaClear) { aaSave(true); return true; }
    return false;
  }
  /* ───────── Finance Dashboard (CEO): a reporting month against a comparison month, from the General Ledger (server script
     ceo_finance) ─────────  Own filters: months, cost centre (Profit & Loss only) and display currency (converted here with the
     rate the server returns); the toolbar company applies too. Layout follows the "Finance Dashboard" design the CEO gave. */
  Object.assign(AR, { 'BS - P&L compare': 'مقارنة الميزانية والأرباح', 'Monthly comparison': 'مقارنة شهرية', 'Comparison': 'المقارنة', 'Reporting': 'التقرير', 'Cost centre': 'مركز التكلفة',
    'Currency': 'العملة', 'Revenue': 'الإيرادات', 'Gross Margin': 'هامش الربح الإجمالي', 'Net Profit': 'صافي الربح', 'Cash & Bank': 'النقد والبنوك', 'Margin': 'الهامش',
    'Profit & Loss': 'الأرباح والخسائر', 'Balance Sheet': 'الميزانية العمومية', 'Account': 'الحساب', 'Change': 'التغير', 'Cost of Sales': 'تكلفة المبيعات', 'Gross Profit': 'إجمالي الربح',
    'Expenses': 'المصروفات', 'Tax & Zakat': 'الضريبة والزكاة', 'Net Profit / Loss': 'صافي الربح / الخسارة', 'Receivables': 'الذمم المدينة', 'Inventory': 'المخزون',
    'Total Assets': 'إجمالي الأصول', 'Payables': 'الذمم الدائنة', 'Total Liabilities': 'إجمالي الخصوم', 'Total Equity': 'إجمالي حقوق الملكية', 'ERP source: General Ledger': 'المصدر: دفتر الأستاذ العام',
    'All group companies': 'كل شركات المجموعة', 'Period': 'الفترة', 'Yearly': 'سنوي', 'Quarterly': 'ربع سنوي', 'Last 6 months': 'آخر 6 أشهر', 'Custom range': 'فترة مخصصة',
    'Comparison from': 'المقارنة من', 'Comparison to': 'المقارنة إلى', 'Reporting from': 'التقرير من', 'Reporting to': 'التقرير إلى', 'to': 'حتى', 'at': 'في',
    'Choose a start and an end date for both periods.': 'اختر تاريخ البداية والنهاية للفترتين.', 'All cost centres': 'كل مراكز التكلفة' });
  const FX = { month: '', compare: '', cc: '', cur: 'SAR' };
  const ymOf = (y, m) => y + '-' + String(m).padStart(2, '0');
  function fxDefaults() {
    if (FX.month) return;
    /* the last complete month against the month before it; the current month can be chosen */
    const td = today(), prev = (yy, mm) => (mm === 1 ? [yy - 1, 12] : [yy, mm - 1]), r = prev(Number(td.slice(0, 4)), Number(td.slice(5, 7))), c = prev(r[0], r[1]);
    FX.month = ymOf(r[0], r[1]); FX.compare = ymOf(c[0], c[1]);
  }
  const fxSig = () => { fxDefaults(); return [FX.month, FX.compare, FX.cc].join('|'); };
  function fxMonths() {
    const td = today(); let y = Number(td.slice(0, 4)), m = Number(td.slice(5, 7)); const out = [];
    for (let i = 0; i < 24; i++) { out.push(ymOf(y, m)); m = m - 1; if (!m) { m = 12; y = y - 1; } }
    return out;
  }
  const monLabel = v => t(MONTHS[Number(String(v).slice(5, 7)) - 1] || '') + ' ' + String(v).slice(0, 4);
  /* Second dashboard below: yearly, quarterly, the last 6 months or a custom range, each against its own comparison period.
     The block works out both date ranges; a period that runs past today stops today and its comparison is cut to the same length. */
  const FP = { type: 'year', year: '', cyear: '', q: '', cq: '', from: '', to: '', cfrom: '', cto: '', cc: '', cur: 'SAR' };
  const FP_TYPES = [['year', 'Yearly'], ['quarter', 'Quarterly'], ['6m', 'Last 6 months'], ['custom', 'Custom range']];
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const qOf = (y, q) => y + '-Q' + q;
  function fpDefaults() {
    if (FP.year) return;
    const td = today(), y = Number(td.slice(0, 4)), q = Math.ceil(Number(td.slice(5, 7)) / 3), lq = q === 1 ? [y - 1, 4] : [y, q - 1], pq = lq[1] === 1 ? [lq[0] - 1, 4] : [lq[0], lq[1] - 1];
    FP.year = String(y); FP.cyear = String(y - 1); FP.q = qOf(lq[0], lq[1]); FP.cq = qOf(pq[0], pq[1]);
    FP.from = y + '-01-01'; FP.to = td; FP.cfrom = (y - 1) + '-01-01'; FP.cto = addDays(td, -365);
  }
  function fpRange() {
    fpDefaults();
    const td = today(); let r, c, rl, cl;
    if (FP.type === 'year') { r = [FP.year + '-01-01', FP.year + '-12-31']; c = [FP.cyear + '-01-01', FP.cyear + '-12-31']; rl = FP.year; cl = FP.cyear; }
    else if (FP.type === 'quarter') {
      const qr = v => { const y = Number(v.slice(0, 4)), n = Number(v.slice(6)); return [ymOf(y, 3 * n - 2) + '-01', ymOf(y, 3 * n) + '-' + lastDay(y, 3 * n)]; };
      r = qr(FP.q); c = qr(FP.cq); rl = 'Q' + FP.q.slice(6) + ' ' + FP.q.slice(0, 4); cl = 'Q' + FP.cq.slice(6) + ' ' + FP.cq.slice(0, 4);
    } else if (FP.type === '6m') {
      const y = Number(td.slice(0, 4)), m = Number(td.slice(5, 7)), at = k => { let yy = y, mm = m - k; while (mm < 1) { mm = mm + 12; yy = yy - 1; } return [yy, mm]; };
      const e = at(1), s = at(6), ce = at(7), cs = at(12);
      r = [ymOf(s[0], s[1]) + '-01', ymOf(e[0], e[1]) + '-' + lastDay(e[0], e[1])]; c = [ymOf(cs[0], cs[1]) + '-01', ymOf(ce[0], ce[1]) + '-' + lastDay(ce[0], ce[1])];
      rl = monLabel(r[0]) + ' – ' + monLabel(r[1]); cl = monLabel(c[0]) + ' – ' + monLabel(c[1]);
    } else { r = [FP.from, FP.to]; c = [FP.cfrom, FP.cto]; rl = FP.from + ' – ' + FP.to; cl = FP.cfrom + ' – ' + FP.cto; }
    let cut = false;
    if (r[1] > td) { cut = true; r = [r[0], td]; const len = diff(r[0], r[1]), ce2 = addDays(c[0], len); if (ce2 < c[1]) c = [c[0], ce2]; }
    if (cut && FP.type !== 'custom') { rl = rl + ' (' + t('to') + ' ' + r[1] + ')'; cl = cl + ' (' + t('to') + ' ' + c[1] + ')'; }
    return { r, c, rl, cl, ok: !!(r[0] && r[1] && c[0] && c[1] && r[0] <= r[1] && c[0] <= c[1]) };
  }
  const fpSig = () => { const x = fpRange(); return [S.company, x.r.join('~'), x.c.join('~'), FP.cc].join('|'); };
  async function fpLoad() {
    const x = fpRange(), sig = fpSig();
    if (!x.ok) { S.finP = { _sig: sig, _error: t('Choose a start and an end date for both periods.') }; render(); return; }
    if (S.fpBusy === sig) return; S.fpBusy = sig;
    try { const d = await post('ceo_finance', { period: 'range', from_date: x.r[0], to_date: x.r[1], compare_from: x.c[0], compare_to: x.c[1], cost_center: FP.cc, company: S.company || '' }); if (fpSig() === sig) { d._sig = sig; S.finP = d; } }
    catch (e) { if (fpSig() === sig) S.finP = { _sig: sig, _error: e.message || String(e) }; }
    if (S.fpBusy === sig) S.fpBusy = null;
    if (!disposed) render();
  }
  const fxSel = (lbl, attr, opts, val) => '<label class="fx-f"><span>' + esc(t(lbl)) + '</span><select class="cc-input" ' + attr + '>'
    + opts.map(o => '<option value="' + esc(o[0]) + '"' + (o[0] === val ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select></label>';
  const fxDate = (lbl, k, val) => '<label class="fx-f"><span>' + esc(t(lbl)) + '</span><input type="date" class="cc-input" data-fp="' + k + '" data-fk="fp:' + k + '" value="' + esc(val) + '" max="' + today() + '"></label>';
  /* one dashboard: KPI cards, Profit & Loss and Balance Sheet for a reporting period (index 1) against a comparison period (index 0) */
  function fxBody(d, st, rl, cl, cs) {
    const cur = (d.currencies || []).find(c => c.code === st.cur) || { code: 'SAR', sar_per: 1 };
    const conv = v => (v == null ? v : v / (cur.sar_per || 1)), M = (v, compact) => money(conv(v), cur.code, compact);
    const pl = d.pl, bs = d.bs;
    const gp = i => pl.revenue[i] - pl.cogs[i], np = i => gp(i) - pl.expenses[i] - pl.tax[i], mg = (v, i) => (pl.revenue[i] ? 100 * v / pl.revenue[i] : null);
    /* no percentage when the figure changes sign (a loss turning into a profit): the amount says it */
    const ch = (a, b) => (a && (a > 0) === (b > 0) ? 100 * (b - a) / Math.abs(a) : null);
    const delta = (a, b) => { const v = ch(a, b); return v == null ? '—' : '<span class="' + (v < 0 ? 'cc-neg' : 'cc-pos') + '">' + (v > 0 ? '+' : '') + pct(v) + '</span>'; };
    let h = '<div class="cc-kpis fx-kpis">'
      + kpi({ label: t('Revenue') + ' · ' + rl, value: M(pl.revenue[1], 1), sub: t('vs') + ' ' + esc(cs) + ': ' + delta(pl.revenue[0], pl.revenue[1]) })
      + kpi({ label: t('Gross Margin'), value: M(gp(1), 1), sub: t('Margin') + ' ' + pct(mg(gp(1), 1)) + ' · ' + esc(cs) + ' ' + pct(mg(gp(0), 0)) })
      + kpi({ label: t('Net Profit'), value: M(np(1), 1), tone: np(1) < 0 ? 'bad' : '', sub: t('Margin') + ' ' + pct(mg(np(1), 1)) + ' · ' + esc(cs) + ' ' + pct(mg(np(0), 0)) })
      + kpi({ label: t('Cash & Bank'), value: M(bs.cash[1], 1), sub: t('vs') + ' ' + esc(cs) + ': ' + delta(bs.cash[0], bs.cash[1]) })
      + '</div>';
    /* good = which direction of change is good news: +1 up is good, -1 up is bad, 0 neutral */
    const row = (label, a, b, good, strong) => {
      const v = b - a, p = ch(a, b), tone = !v || !good ? '' : (v * good > 0 ? 'cc-pos' : 'cc-neg');
      return '<tr' + (strong ? ' class="fx-tot"' : '') + '><td>' + esc(t(label)) + '</td><td class="num">' + M(a) + '</td><td class="num">' + M(b) + '</td><td class="num ' + tone + '">' + (v > 0 ? '+' : '') + M(v)
        + (p == null ? '' : ' <small>' + (p > 0 ? '+' : '') + pct(p) + '</small>') + '</td></tr>';
    };
    const table = rows => '<div class="cc-table-wrap"><table class="fx-table"><thead><tr><th>' + t('Account') + '</th><th class="num">' + esc(cl) + '</th><th class="num">' + esc(rl) + '</th><th class="num">' + t('Change') + '</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
    h += '<div class="cc-ins-2 fx-two">' + panel(t('Profit & Loss'), table([row('Revenue', pl.revenue[0], pl.revenue[1], 1), row('Cost of Sales', pl.cogs[0], pl.cogs[1], -1), row('Gross Profit', gp(0), gp(1), 1, 1),
      row('Expenses', pl.expenses[0], pl.expenses[1], -1), row('Tax & Zakat', pl.tax[0], pl.tax[1], -1), row('Net Profit / Loss', np(0), np(1), 1, 1)]), esc(st.cc || t('All cost centres')))
      + panel(t('Balance Sheet'), table([row('Cash & Bank', bs.cash[0], bs.cash[1], 1), row('Receivables', bs.receivables[0], bs.receivables[1], 0), row('Inventory', bs.inventory[0], bs.inventory[1], 0),
        row('Total Assets', bs.assets[0], bs.assets[1], 1, 1), row('Payables', bs.payables[0], bs.payables[1], 0), row('Total Liabilities', bs.liabilities[0], bs.liabilities[1], -1, 1), row('Total Equity', bs.equity[0], bs.equity[1], 1, 1)]),
        esc(t('at') + ' ' + d.compare.to + ' · ' + d.report.to)) + '</div>';
    h += '<p class="cc-basis">' + esc(t('ERP source: General Ledger') + '. ' + t('Revenue = Income accounts. Cost of sales = Cost of Goods Sold accounts and the "Cost of Sale" group. Tax & Zakat = the zakat / tax-on-profit expense accounts. Expenses = every other expense account. Period closing entries are left out. Balance sheet = ledger balances at the end of each period; equity includes the result not yet closed.'))
      + (st.cc ? ' ' + esc(t('The cost centre filters the Profit & Loss only; the balance sheet is for the whole company.')) : '') + (d.company ? '' : ' ' + esc(t('All companies are added together in SAR; transactions between group companies are not eliminated.')))
      + (cur.code !== 'SAR' ? ' ' + esc('1 ' + cur.code + ' = ' + cur.sar_per + ' SAR (' + t('Currency Exchange') + ', ' + cur.date + ').') : '') + ' ' + esc(t('As of') + ' ' + d.asof) + '</p>';
    return h;
  }
  function finance() {
    const d = S.fin; if (!d) return '';
    const cm = monLabel(d.compare.month), rm = monLabel(d.report.month), cmS = t(MONTHS[Number(d.compare.month.slice(5, 7)) - 1]);
    const months = fxMonths().map(v => [v, monLabel(v)]), ccs = [['', t('All cost centres')]].concat((d.cost_centers || []).map(x => [x, x])), curs = (d.currencies || []).map(c => [c.code, c.code]);
    let h = '<div class="fx"><header class="fx-top"><h2>' + t('BS - P&L compare') + '</h2><p class="muted">' + esc(d.company || t('All group companies')) + ' · ' + t('Monthly comparison') + ' · ' + esc(cm) + ' → ' + esc(rm) + '</p></header>';
    h += '<div class="fx-filters">' + fxSel('Comparison', 'data-fx="compare" data-fk="fx:compare"', months, FX.compare) + fxSel('Reporting', 'data-fx="month" data-fk="fx:month"', months, FX.month)
      + fxSel('Cost centre', 'data-fx="cc" data-fk="fx:cc"', ccs, FX.cc) + fxSel('Currency', 'data-fx="cur" data-fk="fx:cur"', curs, FX.cur) + '</div>';
    h += fxBody(d, FX, rm, cm, cmS) + '</div>';
    /* second dashboard */
    const x = fpRange(), P = S.finP && S.finP._sig === fpSig() ? S.finP : null;
    if (!P && S.fpBusy !== fpSig()) setTimeout(fpLoad, 0);
    const y0 = Number(today().slice(0, 4)), years = Array.from({ length: 8 }, (_, i) => String(y0 - i)).map(v => [v, v]);
    const quarters = []; { let y = y0, q = Math.ceil(Number(today().slice(5, 7)) / 3); for (let i = 0; i < 12; i++) { quarters.push([qOf(y, q), 'Q' + q + ' ' + y]); q = q - 1; if (!q) { q = 4; y = y - 1; } } }
    let f = fxSel('Period', 'data-fp="type" data-fk="fp:type"', FP_TYPES.map(o => [o[0], t(o[1])]), FP.type);
    if (FP.type === 'year') f += fxSel('Comparison', 'data-fp="cyear" data-fk="fp:cyear"', years, FP.cyear) + fxSel('Reporting', 'data-fp="year" data-fk="fp:year"', years, FP.year);
    else if (FP.type === 'quarter') f += fxSel('Comparison', 'data-fp="cq" data-fk="fp:cq"', quarters, FP.cq) + fxSel('Reporting', 'data-fp="q" data-fk="fp:q"', quarters, FP.q);
    else if (FP.type === '6m') f += '<p class="fx-f fx-note"><span>' + t('Comparison') + '</span><b>' + esc(x.cl) + '</b></p><p class="fx-f fx-note"><span>' + t('Reporting') + '</span><b>' + esc(x.rl) + '</b></p>';
    else f += fxDate('Comparison from', 'cfrom', FP.cfrom) + fxDate('Comparison to', 'cto', FP.cto) + fxDate('Reporting from', 'from', FP.from) + fxDate('Reporting to', 'to', FP.to);
    f += fxSel('Cost centre', 'data-fp="cc" data-fk="fp:cc"', ccs, FP.cc) + fxSel('Currency', 'data-fp="cur" data-fk="fp:cur"', curs, FP.cur);
    const pt = (FP_TYPES.find(o => o[0] === FP.type) || [, ''])[1];
    h += '<div class="fx fx-p"><header class="fx-top"><h2>' + t('BS - P&L compare') + ' · ' + t(pt) + '</h2><p class="muted">' + esc(d.company || t('All group companies')) + ' · ' + esc(x.cl) + ' → ' + esc(x.rl) + '</p></header>'
      + '<div class="fx-filters ' + (FP.type === 'custom' ? 'fx-filters-7' : 'fx-filters-5') + '">' + f + '</div>';
    if (P && P._error) h += stateBox('error', 'Source unavailable', P._error);
    else if (!P) h += '<p class="fx-skel muted" role="status" aria-busy="true">' + t('Loading…') + '</p>';
    else h += fxBody(P, FP, x.rl, x.cl, FP.type === 'year' ? x.cl.slice(0, 4) : x.cl);
    return h + '</div>';
  }
  /* ───────── Deep dive: the views of CEO Command Center v1, read from v1's own server scripts (same figures) ─────────
     One section at a time; follows the period and company filters; drill-downs pass each level's key as the
     parameter of the same name (company, division, location, salesperson, customer), as v1 did. */
  const AN_SECTIONS = {
    sales: [['sales', 'Sales'], ['depts', 'Item departments'], ['quotes', 'Quotations'], ['orders', 'Sales orders'], ['backlog', 'Order backlog'], ['qbacklog', 'Quotation backlog']],
    finance: [['coll', 'Collections'], ['recv', 'Receivables'], ['pay', 'Supplier payables'], ['cash', 'Cash & 13-week outlook'], ['plans', 'Collection plans']],
    procurement: [['proc', 'Purchasing']],
    legal: [['taradhi', 'Taradhi cases'], ['legalcases', 'Legal cases']]
  };
  const AN_CHAIN5 = ['company', 'division', 'location', 'salesperson', 'records'];
  const AN_SPEC = {
    sales: { m: 'ceo_command_center_sales', args: {}, chain: AN_CHAIN5, start: 'division' },
    depts: { m: 'ceo_command_center_sales', args: { view: 'department' } },
    quotes: { m: 'ceo_command_center_sales_support', args: {} },
    orders: { m: 'ceo_command_center_sales_orders', args: {} },
    backlog: { m: 'ceo_command_center_sales_backlog', args: { kind: 'orders' }, chain: AN_CHAIN5, start: 'division' },
    qbacklog: { m: 'ceo_command_center_sales_backlog', args: { kind: 'quotations' }, chain: AN_CHAIN5, start: 'division' },
    coll: { m: 'ceo_command_center_collections', args: {}, chain: ['company', 'location', 'salesperson', 'customer', 'records'], start: 'company', dt: 'Payment Entry' },
    recv: { m: 'ceo_command_center_receivables', args: {}, chain: ['company', 'division', 'location', 'salesperson', 'customer', 'records'], start: 'company', dt: 'Sales Invoice', asOf: 1 },
    pay: { m: 'ceo_command_center_finance_details', args: { mode: 'payables' }, asOf: 1 },
    cash: { m: 'ceo_command_center_finance_details', args: { mode: 'cash' } },
    plans: { m: 'ceo_command_center_finance_details', args: { mode: 'plans' }, asOf: 1 },
    proc: { m: 'ceo_command_center_procurement', args: {} },
    taradhi: { m: 'ceo_command_center_legal_taradhi', args: { category: 'taradhi' }, asOf: 1 },
    legalcases: { m: 'ceo_command_center_legal_taradhi', args: { category: 'legal' }, asOf: 1 }
  };
  const AN_LEVEL = { company: 'Company', division: 'Division', location: 'Location', salesperson: 'Salesperson', customer: 'Customer', records: 'Records' };
  const AN = { sel: {}, st: {}, data: new Map() };
  const anSec = () => { const l = AN_SECTIONS[S.tab] || []; const s = AN.sel[S.tab]; return l.some(x => x[0] === s) ? s : (l[0] || [])[0]; };
  const anSt = sec => AN.st[sec] || (AN.st[sec] = { path: [], page: 0 });
  function anLevel(sec) {
    const sp = AN_SPEC[sec], st = anSt(sec); if (!sp.chain) return '';
    if (st.path.length) return sp.chain[sp.chain.indexOf(st.path[st.path.length - 1].level) + 1] || 'records';
    return S.company && sp.start === 'company' ? sp.chain[1] : sp.start;
  }
  function anParams(sec) {
    const sp = AN_SPEC[sec], st = anSt(sec), p = Object.assign({ from_date: S.from, to_date: S.to, company: S.company || '' }, sp.args);
    if (sp.chain) { p.level = anLevel(sec); st.path.forEach(x => { p[x.level] = x.key; }); p.record_page = String(st.page || 0); }
    return p;
  }
  const anKey = sec => sec + '|' + JSON.stringify(anParams(sec));
  async function anLoad(sec, force) {
    const k = anKey(sec), cur = AN.data.get(k);
    if (cur && (cur.busy || (cur.d && !force))) return;
    AN.data.set(k, { busy: true, d: cur && cur.d }); render();
    try { const d = await post(AN_SPEC[sec].m, anParams(sec)); AN.data.set(k, { d }); }
    catch (e) { if (disposed || (e && e.name === 'AbortError')) return; AN.data.set(k, { err: String(e && e.message || e) }); }
    if (!disposed) render();
  }
  const anMoney = (v, cur) => money(v, cur || 'SAR', 1);
  const anKpis = list => '<div class="cc-kpis cc-kpis-d">' + list.filter(Boolean).map(o => kpi(o)).join('') + '</div>';
  function anTrend(trend, title, cur) {
    if (!trend || !trend.length) return '';
    const v = trend.map(x => Number(x.amount) || 0), L = trend.map(x => x.date);
    return panel(t(title), '<div class="cc-an-trend">' + sparkBars(v, L, null, -1, { unit: 'SAR', caption: t(title) }) + '</div><div class="cc-an-axis"><span>' + fmtDate(L[0]) + '</span><span>' + fmtDate(L[L.length - 1]) + '</span></div>', anMoney(v.reduce((a, b) => a + b, 0), cur));
  }
  function anBars(rows, label, val, fmt, opts) {
    opts = opts || {};
    if (!rows || !rows.length) return '<p class="muted">' + t('No records in this scope.') + '</p>';
    const mx = Math.max(1, ...rows.map(r => Math.abs(val(r)) || 0)), tot = rows.reduce((a, r) => a + (Number(val(r)) || 0), 0);
    return '<div class="cc-an-bars">' + rows.map((r, i) => {
      const inner = '<span class="cc-an-l" title="' + esc(label(r)) + '">' + esc(label(r) || t('Not set')) + '</span><span class="cc-att-b"><i class="' + (opts.bad && opts.bad(r, i) ? 'bad' : '') + '" style="width:' + (100 * Math.abs(val(r) || 0) / mx).toFixed(1) + '%"></i></span><b class="num">' + fmt(val(r), r) + '</b>' + (opts.share ? '<small class="num muted">' + pct(tot ? 100 * val(r) / tot : 0) + '</small>' : '');
      return opts.drill ? '<button type="button" class="cc-an-r cc-an-drill" data-an-drill="' + i + '">' + inner + '</button>' : '<div class="cc-an-r">' + inner + '</div>';
    }).join('') + '</div>';
  }
  const anSlug = dt => '/app/' + String(dt).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function anRecords(rows, dt, cols, cur) {
    if (!rows || !rows.length) return '<p class="muted">' + t('No records in this scope.') + '</p>';
    cols = cols || Object.keys(rows[0]).filter(k => rows[0][k] == null || typeof rows[0][k] !== 'object').slice(0, 7);
    const head = k => t(k.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()));
    const cell = (r, k) => { const v = r[k]; if (k === 'name' && dt) return '<a href="' + esc(anSlug(r.doctype || dt) + '/' + encodeURIComponent(v)) + '">' + esc(v) + '</a>';
      if (typeof v === 'number' && /amount|outstanding|value|balance|received|estimate/i.test(k)) return anMoney(v, cur); if (typeof v === 'number') return n0(v); return esc(v == null ? '' : v); };
    return '<div class="cc-table-wrap"><table><thead><tr>' + cols.map(k => '<th' + (typeof rows[0][k] === 'number' ? ' class="num"' : '') + '>' + esc(head(k)) + '</th>').join('') + '</tr></thead><tbody>'
      + rows.map(r => '<tr>' + cols.map(k => '<td' + (typeof r[k] === 'number' ? ' class="num"' : '') + '>' + cell(r, k) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  }
  function anDrillPanel(sec, d, groups, valF, title, dt, cur) {
    const st = anSt(sec), lvl = anLevel(sec);
    const crumbs = '<nav class="cc-an-crumbs" aria-label="' + esc(t('Drill-down')) + '"><button type="button" data-an-crumb="0"' + (st.path.length ? '' : ' aria-current="true"') + '>' + t('All') + '</button>'
      + st.path.map((x, i) => '<span aria-hidden="true">›</span><button type="button" data-an-crumb="' + (i + 1) + '"' + (i === st.path.length - 1 ? ' aria-current="true"' : '') + '>' + esc(x.label || t('Not set')) + '</button>').join('') + '</nav>';
    if (lvl === 'records') {
      const recs = d.records || (d.current && d.current.records) || [];
      const pager = '<div class="cc-pager"><span>' + t('Page') + ' ' + (st.page + 1) + '</span><span class="cc-pager-b"><button class="cc-btn sm" data-an-page="-1"' + (st.page ? '' : ' disabled') + '>' + t('Previous') + '</button><button class="cc-btn sm" data-an-page="1"' + (recs.length >= 50 ? '' : ' disabled') + '>' + t('Next') + '</button></span></div>';
      return panel(t(title) + ' · ' + t('Records'), crumbs + anRecords(recs, d.doctype || dt, null, cur) + pager);
    }
    const rows = (groups || []).slice().sort((a, b) => (valF(b) || 0) - (valF(a) || 0));
    AN.groups = rows;
    return panel(t(title) + ' · ' + t('by') + ' ' + t(AN_LEVEL[lvl] || lvl), crumbs + anBars(rows, r => r.label, valF, v => anMoney(v, cur), { drill: 1, share: 1 }), esc(t('Select a row to drill down')));
  }
  function anSection(sec, d) {
    const cur = d.currency || 'SAR';
    if (sec === 'sales') {
      const c = d.current || {}, p = d.previous || {}, y = d.last_year || {};
      return anKpis([{ label: t('Net invoiced sales'), value: anMoney(c.amount, cur), sub: n0(c.count) + ' ' + t('invoices') + ' · ' + t('returns') + ' ' + anMoney(c.returns_amount, cur) },
        { label: t('Previous period'), value: anMoney(p.amount, cur), sub: chg(c.amount, p.amount) + ' · ' + esc(rangeLabel(p.from_date, p.to_date)) },
        { label: t('Same dates last year'), value: anMoney(y.amount, cur), sub: chg(c.amount, y.amount) + ' · ' + esc(rangeLabel(y.from_date, y.to_date)) }])
        + anTrend(c.trend, 'Sales trend', cur) + anDrillPanel(sec, d, c.groups, r => r.amount, 'Sales', d.doctype, cur);
    }
    if (sec === 'depts') return anKpis([{ label: t('Net invoiced sales'), value: anMoney(d.header_total, cur), sub: n0(d.header_docs) + ' ' + t('invoices') }])
      + panel(t('Sales by item department'), anBars((d.departments || []).slice().sort((a, b) => b.amount - a.amount), r => r.label, r => r.amount, v => anMoney(v, cur), { share: 1 }));
    if (sec === 'quotes') {
      const s = d.summary || {};
      return anKpis([{ label: t('Quotations'), value: n0(s.count), sub: anMoney(s.amount, cur) }].concat((d.cards || []).map(c => ({ label: t(c.label), value: n0(c.count), sub: anMoney(c.amount, cur) }))))
        + anTrend(d.trend, 'Quotation activity', cur)
        + '<div class="cc-grid2">' + panel(t('By workflow status'), anBars(d.status_groups, r => t(r.label), r => r.amount, (v, r) => n0(r.count) + ' · ' + anMoney(v, cur)))
        + panel(t('Order conversion of submitted quotations'), anBars(d.order_conversion, r => t(r.status), r => r.amount, (v, r) => n0(r.count) + ' · ' + anMoney(v, cur), { share: 1 })) + '</div>';
    }
    if (sec === 'orders') {
      const s = d.summary || {};
      const tb = (rows, nameK) => coTable(rows.slice(0, 15), [[t(nameK === 'brand' ? 'Brand' : 'Salesperson'), r => esc(r[nameK])], [t('Orders'), r => n0(r.orders), 1], [t('Order value'), r => anMoney(r.achieved, cur), 1], [t('Target'), r => r.target == null ? '<span class="muted">' + t('Not set') + '</span>' : anMoney(r.target, cur), 1], [t('Achieved'), r => r.achievement == null ? '<span class="muted">—</span>' : pct(r.achievement), 1]]);
      return anKpis([{ label: t('Sales orders booked'), value: anMoney(s.value, cur), sub: n0(s.count) + ' ' + t('orders') }, s.closed && { label: t('Closed'), value: anMoney(s.closed.value, cur), sub: n0(s.closed.count) + ' ' + t('orders') },
        s.on_hold && { label: t('On hold'), value: anMoney(s.on_hold.value, cur), sub: n0(s.on_hold.count) + ' ' + t('orders'), tone: s.on_hold.count ? 'warn' : '' }])
        + anTrend(d.trend, 'Sales order trend', cur)
        + '<div class="cc-grid2">' + panel(t('Salesperson-wise order performance'), tb(d.sales_persons || [], 'sales_person'), n0((d.sales_persons || []).length)) + panel(t('Brand-wise order performance'), tb(d.brands || [], 'brand'), n0((d.brands || []).length)) + '</div>';
    }
    if (sec === 'backlog' || sec === 'qbacklog') {
      const s = d.summary || {};
      return anKpis([{ label: t(sec === 'backlog' ? 'Open order backlog' : 'Open quotation backlog'), value: anMoney(s.amount, cur), sub: n0(s.count) + ' ' + t('documents') + ' · ' + t('all dates') }].concat((d.categories || []).map(c => ({ label: t(c.label), value: anMoney(c.amount, cur), sub: n0(c.count) + ' ' + t('documents') }))))
        + anDrillPanel(sec, d, d.groups, r => r.amount, sec === 'backlog' ? 'Order backlog' : 'Quotation backlog', d.doctype, cur);
    }
    if (sec === 'coll') {
      const s = d.summary || {};
      return anKpis([{ label: t('Customer receipts'), value: anMoney(s.receipts_amount, cur), sub: n0(s.receipts_count) + ' ' + t('payments') }, { label: t('Unallocated'), value: anMoney(s.unallocated_amount, cur), sub: t('not yet matched to invoices'), tone: s.unallocated_amount ? 'warn' : '' },
        { label: t('Customer refunds'), value: anMoney(s.refunds_amount, cur), sub: n0(s.refunds_count) + ' ' + t('payments') }])
        + anTrend(d.trend, 'Collections trend', cur) + anDrillPanel(sec, d, d.groups, r => r.amount, 'Collections', 'Payment Entry', cur);
    }
    if (sec === 'recv') {
      const s = d.summary || {};
      return anKpis([{ label: t('Receivables outstanding'), value: anMoney(s.outstanding_amount, cur), sub: n0(s.outstanding_count) + ' ' + t('invoices') }, { label: t('Overdue'), value: anMoney(s.overdue_amount, cur), sub: n0(s.overdue_count) + ' ' + t('invoices'), tone: s.overdue_amount ? 'bad' : '' },
        { label: t('Credits'), value: anMoney(s.credits_amount, cur), sub: n0(s.credits_count) + ' ' + t('invoices') }])
        + panel(t('Invoice balances by ageing'), anBars((d.ageing || []).filter(a => a.count), r => t(r.label), r => r.amount, (v, r) => n0(r.count) + ' · ' + anMoney(v, cur), { bad: (r, i) => /61|91|120/.test(r.key || '') }), esc(t('As of') + ' ' + d.as_of))
        + anDrillPanel(sec, d, d.groups, r => r.amount, 'Receivables', 'Sales Invoice', cur);
    }
    if (sec === 'pay') {
      const s = d.summary || {}, sup = (d.groups || []).slice().sort((a, b) => b.amount - a.amount).slice(0, 15), late = (d.records || []).slice().sort((a, b) => (b.days_overdue || 0) - (a.days_overdue || 0)).slice(0, 20);
      return anKpis([{ label: t('Supplier payables'), value: anMoney(s.amount, cur), sub: n0(s.count) + ' ' + t('invoices') }, { label: t('Overdue'), value: anMoney(s.overdue, cur), sub: n0(s.overdue_count) + ' ' + t('invoices'), tone: s.overdue ? 'bad' : '' },
        { label: t('Supplier credits'), value: anMoney(s.credits, cur), sub: n0(s.credit_count) + ' ' + t('invoices') }])
        + '<div class="cc-grid2">' + panel(t('Due-date ageing'), anBars((d.ageing || []).filter(a => a.count), r => t(r.label), r => r.amount, (v, r) => n0(r.count) + ' · ' + anMoney(v, cur), { bad: r => /61|90/.test(r.label) }))
        + panel(t('Largest supplier balances'), anBars(sup, r => r.label, r => r.amount, (v, r) => anMoney(v, cur) + (r.overdue ? ' · ' + t('overdue') + ' ' + anMoney(r.overdue, cur) : ''))) + '</div>'
        + panel(t('Most overdue supplier invoices'), anRecords(late, 'Purchase Invoice', ['name', 'supplier_name', 'company', 'due_date', 'days_overdue', 'amount'], cur));
    }
    if (sec === 'cash') {
      const s = d.summary || {}, wk = d.weeks || [], acc = (d.accounts || []).filter(a => a.amount).sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 12);
      const low = wk.length ? Math.min(...wk.map(w => w.closing)) : null;
      return anKpis([{ label: t('Cash & bank balance'), value: anMoney(s.balance, cur), sub: n0(s.account_count) + ' ' + t('accounts') }, { label: t('Net movement in period'), value: anMoney(s.net, cur), sub: t('In') + ' ' + anMoney(s.debit, cur) + ' · ' + t('Out') + ' ' + anMoney(s.credit, cur) },
        low != null && { label: t('Lowest projected balance (13 weeks)'), value: anMoney(low, cur), tone: low < 0 ? 'bad' : '', sub: t('Invoice due-date scenario') }])
        + panel(t('13-week invoice due-date scenario'), d.scenario_available ? coTable(wk, [[t('Week'), w => n0(w.week)], [t('Dates'), w => esc(rangeLabel(w.from, w.to))], [t('Expected receipts'), w => anMoney(w.receipts, cur), 1], [t('Payments due'), w => anMoney(w.payments, cur) + (w.overdue_payments ? '<small class="cc-neg"> · ' + t('incl. overdue') + ' ' + anMoney(w.overdue_payments, cur) + '</small>' : ''), 1], [t('Projected balance'), w => '<span class="' + (w.closing < 0 ? 'cc-neg' : '') + '">' + anMoney(w.closing, cur) + '</span>', 1]]) + '<p class="cc-basis">' + esc(d.scenario_basis || '') + '</p>' : stateBox('', 'Scenario unavailable', d.scenario_error || ''))
        + panel(t('Largest bank and cash balances'), anBars(acc, r => r.name, r => r.amount, v => anMoney(v, cur), { bad: r => r.amount < 0 }));
    }
    if (sec === 'plans') {
      const s = d.summary || {};
      return anKpis([{ label: t('Collection plans'), value: n0(s.plan_count), sub: n0(s.salesperson_count) + ' ' + t('salespeople') }, { label: t('Customers planned'), value: n0(s.row_count) }, { label: t('Receipts matched to plans'), value: anMoney(d.matched_allocated_receipts, cur) }])
        + panel(t('Latest plan per salesperson'), coTable(d.plans || [], [[t('Plan'), r => '<a href="' + esc(anSlug('Sales person weekly collection - Invoice wise') + '/' + encodeURIComponent(r.name)) + '">' + esc(r.name) + '</a>'], [t('Salesperson'), r => esc(r.salesperson)], [t('Date'), r => fmtDate(r.date)], [t('Customers'), r => n0(r.rows), 1]]))
        + '<p class="cc-basis">' + esc(d.basis || '') + '</p>';
    }
    if (sec === 'proc') {
      const c = d.cards || {}, q = d.quality || {};
      const qn = [['placed_missing_location', 'orders without a delivery location'], ['backlog_returned_lines', 'lines with returned quantities'], ['zero_amount_lines', 'zero-value lines'], ['legacy_workflow_states', 'orders in an old workflow state']].filter(x => q[x[0]]);
      return anKpis([c.placed && { label: t('Purchase orders placed'), value: anMoney(c.placed.amount, cur), sub: n0(c.placed.count) + ' ' + t('orders') }, c.receipt && { label: t('Waiting to be received'), value: anMoney(c.receipt.amount, cur), sub: n0(c.receipt.orders) + ' ' + t('orders') },
        c.overdue && { label: t('Overdue receipts'), value: anMoney(c.overdue.amount, cur), sub: n0(c.overdue.orders) + ' ' + t('orders') + ' · ' + n0(c.overdue.lines) + ' ' + t('lines'), tone: c.overdue.amount ? 'bad' : '' },
        c.billing && { label: t('Waiting to be billed'), value: anMoney(c.billing.amount, cur), sub: n0(c.billing.orders) + ' ' + t('orders') }])
        + anTrend(d.trend, 'Purchasing trend', cur)
        + '<div class="cc-grid2">' + panel(t('Order value by supplier'), anBars((d.suppliers || []).slice(0, 12), r => r.label, r => r.amount, (v, r) => n0(r.count) + ' · ' + anMoney(v, cur), { share: 1 })) + panel(t('Orders by purchaser'), anBars(d.purchasers || [], r => r.label, r => r.amount, (v, r) => n0(r.count) + ' · ' + anMoney(v, cur), { share: 1 })) + '</div>'
        + panel(t('Overdue receipt follow-up'), anRecords((d.follow_up || []).slice(0, 25).map(r => ({ name: r.order, supplier: r.supplier, item_name: r.item_name, required: r.required, days_late: r.days, amount: r.amount })), 'Purchase Order', null, cur), n0(d.follow_up_total) + ' ' + t('lines'))
        + (qn.length ? '<div class="cc-note warn"><b>' + t('Data quality') + ':</b> ' + qn.map(x => n0(q[x[0]]) + ' ' + t(x[1])).join(' · ') + '</div>' : '');
    }
    if (sec === 'taradhi' || sec === 'legalcases') {
      const rows = d.rows || [], tot = rows.reduce((a, r) => a + (Number(r.recorded_amount) || 0), 0);
      return anKpis([{ label: t(sec === 'taradhi' ? 'Taradhi cases' : 'Legal cases'), value: n0(d.count), sub: t('Recorded amount') + ' ' + anMoney(tot, 'SAR') }])
        + panel(t(sec === 'taradhi' ? 'Taradhi cases' : 'Legal cases'), coTable(rows, [[t('Case'), r => '<a href="' + esc(anSlug(r.doctype) + '/' + encodeURIComponent(r.name)) + '">' + esc(r.name) + '</a>'], [t('Customer'), r => esc(r.label)], [t('Date'), r => fmtDate(r.date)], [t('Status'), r => esc(r.status || '—')], [t('Recorded amount'), r => anMoney(Number(r.recorded_amount) || 0, 'SAR'), 1]]))
        + '<p class="cc-basis">' + esc(d.basis || '') + '</p>';
    }
    return '';
  }
  function analysis() {
    const list = AN_SECTIONS[S.tab] || [], sec = anSec(); if (!sec) return '';
    const k = anKey(sec), ent = AN.data.get(k);
    if (!ent) setTimeout(() => { if (!disposed) anLoad(sec); }, 0);
    const chips = '<div class="cc-chips cc-an-chips" role="group" aria-label="' + esc(t('Deep dive')) + '">' + list.map(([s, l]) => '<button type="button" data-an-sec="' + s + '" data-fk="an:' + s + '" aria-pressed="' + (s === sec) + '">' + t(l) + '</button>').join('') + '</div>';
    const note = '<p class="cc-basis">' + esc(t('Views from CEO Command Center v1, read from the same server scripts. Follows the period and company filters') + (AN_SPEC[sec].asOf ? '; ' + t('this view shows current balances as of today') : '') + '.') + '</p>';
    let body;
    if (ent && ent.err) body = stateBox(/permission|restricted|access/i.test(ent.err) ? 'restricted' : 'error', /permission|restricted|access/i.test(ent.err) ? 'Permission restricted' : 'Source unavailable', ent.err) + '<p class="cc-center"><button class="cc-btn" data-an-retry="1">' + t('Retry') + '</button></p>';
    else if (!ent || !ent.d) body = skelRows(6);
    else body = '<div' + (ent.busy ? ' class="cc-dim" aria-busy="true"' : '') + '>' + anSection(sec, ent.d) + '</div>';
    return chips + note + body;
  }
  function anClick(d) {
    const sec = anSec(), st = sec && anSt(sec);
    if (d.anSec) { AN.sel[S.tab] = d.anSec; render(); focusFk('an:' + d.anSec); return true; }
    if (d.anDrill !== undefined && st) { const g = (AN.groups || [])[Number(d.anDrill)]; if (g) { st.path.push({ level: anLevel(sec), key: g.key == null ? '' : String(g.key), label: g.label }); st.page = 0; render(); } return true; }
    if (d.anCrumb !== undefined && st) { st.path = st.path.slice(0, Number(d.anCrumb)); st.page = 0; render(); return true; }
    if (d.anPage && st) { st.page = Math.max(0, st.page + Number(d.anPage)); render(); return true; }
    if (d.anRetry && sec) { AN.data.delete(anKey(sec)); render(); return true; }
    return false;
  }
  function department() {
    const d = S.dept[S.tab]; if (!d) return '';
    const dash = d.dashboards || [], rows = d.rows || [];
    let h = '<div class="cc-dept-head"><div><h3>' + esc(deptLabel(S.tab)) + '</h3><p>' + esc(DEPT_TEXT[S.tab] || '') + '</p></div><div class="cc-dept-links">' + dash.map(x => '<a class="cc-btn sm ghost" href="' + esc(x.route) + '">' + esc(x.label) + icon('open') + '</a>').join('') + '</div></div>';
    const inds = (d.indicators || {})[S.tab] || [];
    if (inds.length) h += '<div class="cc-kpis cc-kpis-d">' + inds.slice(0, 6).map(i => kpi({ label: i.label, value: n0(i.value), tone: i.tone === 'bad' ? 'bad' : i.tone === 'warn' ? 'warn' : '', sub: esc(i.basis) })).join('') + '</div>';
    const subs = [['actions', 'Actions', rows.filter(a => a.group !== 'verification').length], ['performance', 'Performance']].concat(AN_SECTIONS[S.tab] ? [['analysis', 'Deep dive']] : []);
    h += '<div class="cc-seg" role="tablist" aria-label="' + esc(deptLabel(S.tab)) + '">' + subs.map(([k, l, c]) => '<button type="button" role="tab" data-sub="' + k + '" data-fk="sub:' + k + '" aria-selected="' + (S.sub === k) + '">' + t(l) + (c != null ? ' <b>' + n0(c) + '</b>' : '') + '</button>').join('') + '</div>';
    if (S.tab === 'dmcc') return h + dmcc(d);
    if (S.sub === 'performance') h += performance(d);
    else if (S.sub === 'analysis' && AN_SECTIONS[S.tab]) h += analysis();
    else if (S.sub === 'upcoming') h += upcomingDept(d);
    else if (S.sub === 'checks') h += checks(d);
    else h += deptActions(d);
    return h;
  }
  function deptActions(d) {
    const all = (d.rows || []).filter(a => a.group !== 'verification'), counts = {};
    all.forEach(a => { counts[a.group] = (counts[a.group] || 0) + 1; });
    const rows = all.filter(a => (!S.group || a.group === S.group) && matchSev(a) && matchQ(a) && (!S.owner || (S.owner === 'unowned' ? a.unowned : !a.unowned)));
    const size = 25, pages = Math.max(1, Math.ceil(rows.length / size)); if (S.page >= pages) S.page = 0;
    const bar = '<div class="cc-qbar"><div class="cc-chips" role="group" aria-label="' + esc(t('Action queue')) + '"><button type="button" data-group="" data-fk="grp:" aria-pressed="' + !S.group + '">' + t('All') + ' <b>' + n0(all.length) + '</b></button>'
      + CEO_GROUPS.map(([k, l]) => '<button type="button" data-group="' + k + '" data-fk="grp:' + k + '" aria-pressed="' + (S.group === k) + '">' + t(l) + ' <b>' + n0(counts[k] || 0) + '</b></button>').join('') + '</div>'
      + '<div class="cc-qtools"><label><span class="sr-only">' + t('Severity') + '</span><select class="cc-input" data-sev data-fk="sev"><option value="">' + t('All severities') + '</option>' + ['critical', 'overdue', 'due_soon', 'pending'].map(k => '<option value="' + k + '"' + (S.severity === k ? ' selected' : '') + '>' + t(SEV[k]) + '</option>').join('') + '</select></label>'
      + '<label><span class="sr-only">' + t('Owner filter') + '</span><select class="cc-input" data-owner data-fk="owner"><option value="">' + t('Owner') + ': ' + t('Anyone') + '</option><option value="unowned"' + (S.owner === 'unowned' ? ' selected' : '') + '>' + t('Unowned only') + '</option><option value="owned"' + (S.owner === 'owned' ? ' selected' : '') + '>' + t('Has owner') + '</option></select></label>' + searchBox('Search actions') + '</div></div>';
    return panel(t('Actions'), bar + sourceNotes(d) + actionList(rows.slice(S.page * size, (S.page + 1) * size), { dept: 1 }) + (rows.length > size ? pagerHTML(rows.length, size) : '')
      + (d.row_total > (d.rows || []).length ? '<p class="cc-basis">Showing the first ' + n0(d.rows.length) + ' of ' + n0(d.row_total) + ' actions. Use the department dashboard for the full list.</p>' : ''), '', 'cc-queue');
  }
  function sourceNotes(d) {
    const bad = (d.sources || []).filter(s => ceoSrc(s) && !['complete', 'configured'].includes(s.state));
    return bad.map(s => '<div class="cc-note ' + (s.state === 'partial' || s.state === 'not_configured' ? 'warn' : 'bad') + '"><b>' + esc(s.label) + ' — ' + esc(t(STATE_TEXT[s.state] || s.state)) + '.</b> ' + esc(s.message || '') + ' Its actions are not counted, so totals here are incomplete.</div>').join('')
      + ((d.sources || []).some(s => s.scope === 'unscoped') && S.company ? '<div class="cc-note">Some sources have no verified Company link and are not filtered by company. They are labelled “No company link” in Source health.</div>' : '');
  }
  function upcomingDept(d) {
    const list = (d.upcoming || []).filter(u => u.dept === S.tab);
    return panel(t('Upcoming commitments'), list.length ? upcomingList(list, true, u => 'data-up-dept="' + (d.upcoming || []).indexOf(u) + '"') : stateBox('', 'No dated commitments in this window', 'Only sources with a recorded date can appear here.'), esc(t('Today') + ' – ' + fmtD(d.horizon || today(), 0)));
  }
  function checks(d) {
    const rows = (d.rows || []).filter(a => a.group === 'verification');
    const body = rows.length ? '<div class="cc-rows">' + rows.map(a => { const id = remember(a); return '<div class="cc-check"><button type="button" class="cc-row cc-row-c" data-key="' + esc(id) + '"><span class="cc-row-main"><span class="cc-row-t">' + esc(a.title) + '</span><span class="cc-row-r">' + esc(a.reason) + '</span></span><span class="cc-row-amt num">' + (a.extra?.count != null ? n0(a.extra.count) + ' ' + t('items') : '') + '</span></button>' + (a.list ? '<button type="button" class="cc-btn sm" data-list="' + esc(id) + '">' + t('Open filtered list') + '</button>' : '') + '</div>'; }).join('') + '</div>'
      : stateBox('', 'No data checks raised', 'All sources for this department returned complete data.');
    return panel(t('Data checks'), body, esc('Source failures, missing mappings, contradictory statuses and incomplete targets. Not counted as business actions.')) + healthBlock(d.sources, S.tab);
  }
  /* Headline cards from the reconciled measures: one card per measure, summed only within a currency. */
  function performanceHighlights(p) {
    const specs = { sales: [['by_company', 'invoiced', 'Invoiced'], ['by_company', 'booked', 'Booked orders']], procurement: [['open_commitments', 'amount', 'Open purchase commitments'], ['receipts', 'amount', 'Receipts in period']],
      finance: [['cash', 'amount', 'Cash & bank'], ['receivables', 'outstanding', 'Receivables outstanding'], ['receivables', 'overdue', 'Overdue receivables'], ['collections', 'amount', 'Customer receipts in period']] }[S.tab] || [];
    const cards = specs.filter(([k]) => p[k]?.rows?.length).map(([k, f, label]) => {
      const by = {}; p[k].rows.forEach(r => { if (r[f] != null && r.currency) by[r.currency] = (by[r.currency] || 0) + Number(r[f]); });
      const curs = Object.keys(by).sort((x, y) => by[y] - by[x]); if (!curs.length) return '';
      return kpi({ label: t(label), value: money(by[curs[0]], curs[0], 1), tone: /Overdue/.test(label) ? 'bad' : '', sub: curs.slice(1).map(c => money(by[c], c, 1)).join(' · ') + (curs.length > 1 ? ' · ' : '') + n0(p[k].rows.length) + ' ' + t('companies'), tip: p[k].basis });
    }).join('');
    return cards ? '<div class="cc-kpis cc-performance-kpis">' + cards + '</div>' : '';
  }
  const PERF_PAL = ['#2b4fc1', '#6b8be0', '#a7b8ec', '#e07a1f', '#1f8a5b', '#8a97a8'];
  const vals = (o, curs) => (curs || Object.keys(o || {})).filter(c => o && o[c] != null).map(c => money(o[c], c, 1)).join(' · ');
  const mLabel = ym => { try { return new Intl.DateTimeFormat(loc(), { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(new Date(ms(ym + '-01'))); } catch (e) { return ym; } };
  /* One card per source: count and value, status split (donut + ranked legend), and a monthly series for the period. */
  function executivePerformance(p) {
    const data = p.executive; if (!data) return '';
    return (data.sections || []).map(sec => {
      const when = sec.date_field ? rangeLabel(data.period[0], data.period[1]) : t('Current snapshot');
      const meta = esc(t(sec.source)) + ' · ' + esc(when);
      if (sec.state !== 'complete') return panel(t(sec.title), stateBox(sec.state, STATE_TEXT[sec.state] || 'Source unavailable', sec.message), meta, 'cc-executive-source');
      const total = sec.total || 0, curs = (sec.currencies || []).slice().sort((x, y) => (sec.values[y] || 0) - (sec.values[x] || 0)), c0 = curs[0];   // largest value leads
      const rows = sec.statuses || [], top = rows.slice(0, 5), rest = rows.slice(5);
      if (rest.length) top.push({ label: t('Other'), count: rest.reduce((x, r) => x + r.count, 0), values: rest.reduce((o, r) => { Object.keys(r.values || {}).forEach(c => { o[c] = (o[c] || 0) + r.values[c]; }); return o; }, {}) });
      let off = 0;
      const stops = top.map((r, i) => { const a = off; off += total ? 100 * r.count / total : 0; return PERF_PAL[i % PERF_PAL.length] + ' ' + a.toFixed(2) + '% ' + off.toFixed(2) + '%'; });
      const kpis = '<div class="cc-kpis cc-kpis-d">' + kpi({ label: t(sec.date_field ? 'Records in period' : 'Current records'), value: n0(total), sub: '<bdi>' + esc(sec.doctype) + '</bdi>' })
        + (c0 ? kpi({ label: t(sec.value_label || 'Value'), value: money(sec.values[c0], c0, 1), sub: curs.length > 1 ? vals(sec.values, curs.slice(1)) : t('Company currency') }) : '') + '</div>';
      const dist = total ? '<div class="cc-distribution"><div class="cc-donut" role="img" aria-label="' + esc(top.map(r => r.label + ': ' + n0(r.count)).join(', ')) + '" style="background:conic-gradient(' + stops.join(',') + ')"><span><b>' + n0(total) + '</b><small>' + t('Records') + '</small></span></div>'
        + '<ul class="cc-perf-legend">' + top.map((r, i) => '<li><i style="background:' + PERF_PAL[i % PERF_PAL.length] + '"></i><span>' + esc(t(r.label)) + '</span><b class="num">' + n0(r.count) + '</b><small class="num">' + (c0 && r.values && r.values[c0] != null ? money(r.values[c0], c0, 1) : pct(total ? 100 * r.count / total : 0)) + '</small></li>').join('') + '</ul></div>'
        : stateBox('', 'No records in this period', t('Nothing was recorded in this source for the selected scope.'));
      const tr = sec.trend || [], useV = !!c0, val = r => (useV ? (r.values || {})[c0] || 0 : r.count), max = Math.max(1, ...tr.map(val));
      const chart = tr.length > 1 && tr.some(r => r.count) ? '<figure class="cc-trend"><figcaption>' + esc(useV ? t(sec.value_label || 'Value') + ' · ' + c0 + ' · ' + t('by month') : t('Records by month')) + '</figcaption><div class="cc-trend-b' + (tr.length > 8 ? ' dense' : '') + '" dir="ltr" role="img" aria-label="'
        + esc(tr.map(r => mLabel(r.label) + ': ' + (useV ? money(val(r), c0, 1).replace(/<[^>]+>/g, '') : n0(r.count))).join(', ')) + '">'
        + tr.map(r => '<span title="' + esc(mLabel(r.label) + ': ' + n0(r.count) + (useV ? ' · ' + c0 + ' ' + n0(val(r)) : '')) + '"><i style="height:' + (100 * val(r) / max).toFixed(1) + '%"></i><small>' + esc(mLabel(r.label)) + '</small></span>').join('') + '</div></figure>' : '';
      const scope = sec.scope === 'unscoped' && S.company ? '<p class="cc-note warn">' + t('No company link') + ' · ' + t('All permitted records') + '</p>' : '';
      return panel(t(sec.title), scope + kpis + dist + chart, meta, 'cc-executive-source');
    }).join('');
  }
  function performance(d) {
    const p = (d.performance || {})[S.tab];
    if (!p) return stateBox('not_configured', 'Not configured', 'No reconciled performance measure is defined for this department yet. Use the department dashboard.');
    let h = performanceHighlights(p) + executivePerformance(p);
    const blk = (title, body, basis) => { h += panel(title, body + (basis ? '<p class="cc-basis">' + esc(basis) + '</p>' : '')); };
    if (p.error) blk('Performance', stateBox(p.error.state, STATE_TEXT[p.error.state] || 'Unavailable', p.error.message));
    if (S.tab === 'sales') {
      if (p.by_company) blk('Sales by company', coTable(p.by_company.rows, [['Company', r => esc(r.company)], ['Invoiced', r => money(r.invoiced, r.currency, 1), 1], ['Booked orders', r => money(r.booked, r.currency, 1), 1], ['Target', r => r.target ? money(r.target, r.currency, 1) + '<br><small class="muted">' + esc(r.target_basis) + '</small>' : '<span class="muted">Not set</span>', 1], ['Attainment', r => r.attainment != null ? attain(r.attainment) : '—', 1]]), p.by_company.basis);
      if (p.quotation_conversion) blk('Quotation conversion', '<div class="cc-kpis cc-kpis-d">' + kpi({ label: 'Submitted quotations', value: n0(p.quotation_conversion.submitted) }) + kpi({ label: 'Ordered / partly ordered', value: n0(p.quotation_conversion.ordered) }) + kpi({ label: 'Conversion', value: pct(p.quotation_conversion.rate) }) + '</div>', p.quotation_conversion.basis);
    } else if (S.tab === 'procurement') {
      if (p.open_commitments) blk('Open purchase commitments', coTable(p.open_commitments.rows, [['Company', r => esc(r.company)], ['Open POs', r => n0(r.count), 1], ['PO value', r => money(r.amount, r.currency, 1), 1]]), p.open_commitments.basis);
      if (p.receipts) blk('Receipts in period', coTable(p.receipts.rows, [['Company', r => esc(r.company)], ['Receipts', r => n0(r.count), 1], ['Net value', r => money(r.amount, r.currency, 1), 1]]), p.receipts.basis);
    } else if (S.tab === 'finance') {
      if (p.cash) blk('Cash & bank', coTable(p.cash.rows, [['Company', r => esc(r.company)], ['GL balance', r => money(r.amount, r.currency, 1), 1]]), p.cash.basis);
      if (p.receivables) blk('Receivables', coTable(p.receivables.rows, [['Company', r => esc(r.company)], ['Outstanding', r => money(r.outstanding, r.currency, 1), 1], ['Overdue', r => money(r.overdue, r.currency, 1), 1], ['Overdue share', r => r.outstanding ? pct(100 * r.overdue / r.outstanding) : '—', 1]]), p.receivables.basis);
      if (p.collections) blk('Customer receipts in period', coTable(p.collections.rows, [['Company', r => esc(r.company)], ['Received', r => money(r.amount, r.currency, 1), 1], ['Entries', r => n0(r.count), 1]]), p.collections.basis);
    } else if (S.tab === 'people') {
      if (p.workforce) blk('Workforce', coTable(p.workforce.rows, [['Company', r => esc(r.company)], ['Active employees', r => n0(r.count), 1]]), p.workforce.basis);
      if (p.payroll) blk('Payroll processing (current month)', p.payroll.rows.length ? coTable(p.payroll.rows, [['Payroll Entry', r => '<bdi>' + esc(r.name) + '</bdi>'], ['Company', r => esc(r.company)], ['Period', r => esc(r.period)], ['Status', r => pill(r.status || (r.docstatus ? 'Submitted' : 'Draft'), r.docstatus == 1 ? 'good' : 'warn')]]) : stateBox('', 'Payroll not run yet', 'No Payroll Entry covers this month. This is not a zero salary cost.'), p.payroll.basis);
    } else if (S.tab === 'projects') {
      if (p.submittal_status) blk('Submittals by status', bars(p.submittal_status.rows), p.submittal_status.basis);
      if (p.approvals) blk('Approvals in period', '<div class="cc-kpis cc-kpis-d">' + kpi({ label: 'Approved submittals', value: n0(p.approvals.count) }) + '</div>', p.approvals.basis);
    } else if (S.tab === 'operations') {
      if (p.trips) blk('Delivery trips in period', bars(p.trips.rows), p.trips.basis);
      if (p.fleet) blk('Fleet master', bars(p.fleet.rows), p.fleet.basis);
    } else if (S.tab === 'manufacturing') {
      if (p.reporting) blk('Daily production reporting (30 days)', coTable(p.reporting.rows, [['Branch', r => esc(r.label)], ['Reports', r => n0(r.count), 1], ['Last report', r => fmtDate(r.last)]]), p.reporting.basis);
      if (p.targets) blk('Targets this month', p.targets.rows.length ? bars(p.targets.rows) : stateBox('not_configured', 'Not configured', 'No Manufacturing Production Target dated this month.'), p.targets.basis);
    }
    return h ? '<div class="cc-perf">' + h + '</div>' : stateBox('not_configured', 'Not configured', 'No reconciled performance measure for this department yet.');
  }
  function bars(rows) {
    if (!rows || !rows.length) return '<p class="muted">No records.</p>';
    const max = Math.max(1, ...rows.map(r => r.count || 0));
    return '<div class="cc-bars">' + rows.map(r => '<div class="cc-bars-r"><span>' + esc(r.label || 'Not set') + '</span><span class="cc-att-b"><i style="width:' + (100 * (r.count || 0) / max).toFixed(1) + '%"></i></span><b class="num">' + n0(r.count) + '</b></div>').join('') + '</div>';
  }
  async function loadDMCC() {
    const scope = key(), epoch = gen, d = S.dept.dmcc;
    if (!d || d._dmccLoading || d.performance?.dmcc?.executive) return;
    d._dmccLoading = true; render();
    const sections = await Promise.all(['Invoice', 'Quotation', 'Project'].map(async entity => {
      const section = { title: { Invoice: 'DMCC invoices', Quotation: 'DMCC quotations', Project: 'DMCC projects' }[entity], source: 'DMCC Dashboard', doctype: entity, date_field: '', scope: 'unscoped', state: 'complete' };
      try {
        let rows = [], total = null;
        do {
          const response = await fetch('/api/method/dmcc_dashboard_proxy?entity=' + entity + '&limit=500&skip=' + rows.length, { credentials: 'same-origin', signal: controller.signal, headers: { Accept: 'application/json' } });
          const payload = await response.json(), page = payload.message;
          if (!response.ok || !Array.isArray(page?.data)) throw new Error(page?.error || 'External source unavailable');
          total = Number(page.total);
          if (!Number.isFinite(total) || total < 0 || total > 5000 || (!page.data.length && rows.length < total)) throw new Error('Complete external totals unavailable; use the DMCC dashboard.');
          rows = rows.concat(page.data);
        } while (rows.length < total);
        if (rows.length !== total) throw new Error('External totals changed; refresh to reconcile.');
        const by = {}, sumV = {}; rows.forEach(row => { const st = row.status || 'Not set', v = entity === 'Invoice' ? Number(row.total_amount) || 0 : null; by[st] = by[st] || { label: st, count: 0, values: {} }; by[st].count++; if (v != null) { by[st].values.SAR = (by[st].values.SAR || 0) + v; sumV.SAR = (sumV.SAR || 0) + v; } });
        Object.assign(section, { total, statuses: Object.values(by).sort((a, b) => b.count - a.count), values: sumV, currencies: Object.keys(sumV), value_label: entity === 'Invoice' ? 'Revenue billed' : '', trend: [] });
      } catch (error) { Object.assign(section, { state: 'unavailable', message: error.message }); }
      return section;
    }));
    if (disposed || scope !== key() || epoch !== gen || S.dept.dmcc !== d) return;
    d._dmccLoading = false; d.performance = d.performance || {}; d.performance.dmcc = d.performance.dmcc || {};
    d.performance.dmcc.executive = { sections, period: [S.from, S.to] }; render();
  }
  function dmcc(d) {
    if (S.sub === 'performance') {
      if (d._dmccLoading) return stateBox('', 'Loading…');
      if (d.performance?.dmcc?.executive) return '<p class="cc-note">' + esc(t('External DMCC · current snapshot · all external companies. ERP filters do not apply and nothing is added to ERP totals.')) + '</p><div class="cc-perf">' + executivePerformance(d.performance.dmcc) + '</div>';
    }
    const c = (d.performance || {}).dmcc?.connection || { state: 'not_configured', message: '' };
    return panel('External DMCC connection', stateBox(c.state, STATE_TEXT[c.state] || c.state, c.message) + '<p class="cc-basis">Exception counts are enabled only after DMCC entity, status, ownership, currency and date mappings are verified. Use the DMCC dashboard for the live external view.</p>',
      esc('From an external system through its own proxy; never added to ERP totals, and a failed connection is never shown as zero.'));
  }
  const skelRows = n => '<div class="cc-rows" aria-busy="true">' + '<div class="cc-skel-row"></div>'.repeat(n) + '</div>';
  function skeleton() {
    if (S.tab === 'approvals') return '<div class="cc-kpis">' + '<div class="cc-skel-kpi"></div>'.repeat(4) + '</div>' + skelRows(5);
    return '<div class="cc-kpis">' + '<div class="cc-skel-kpi"></div>'.repeat(5) + '</div><div class="cc-main2"><div class="cc-panel">' + skelRows(7) + '</div><div class="cc-panel">' + skelRows(7) + '</div></div>';
  }

  /* ───────── Drawer ───────── */
  function drawer() {
    const a = S.drawer; if (!a) return '';
    const dr = S.drill[a.key], dash = depts().find(x => x.key === a.dept)?.dashboards?.[0];
    const row = (k, v, small) => '<dt>' + esc(t(k)) + '</dt><dd>' + v + (small ? '<small>' + esc(small) + '</small>' : '') + '</dd>';
    let body = '<p>' + esc(a.reason) + '</p><dl>'
      + row('Priority', sevPill(a) + ' ' + pill(GROUPS.find(g => g[0] === a.group)?.[1] || a.group, 'muted'))
      + row('Owner', a.owner ? esc(a.owner) : '<span class="cc-unowned">' + t('Unassigned') + '</span>', a.owner_basis !== 'unassigned' ? a.owner_basis : 'No responsible person recorded. The record creator is not treated as the owner.')
      + row('Due', a.due ? fmtDate(a.due) + (a.overdue_days ? ' · <span class="bad-text">' + esc(daysTxt(a.overdue_days)) + ' ' + t('overdue') + '</span>' : '') : '—', a.due_basis || (a.age_days != null ? a.age_days + ' days since last change' : ''))
      + row('Amount', a.amount != null ? money(a.amount, a.currency) : 'Not available', a.amount_basis || 'No verified amount for this action.')
      + row('Status', esc(a.status || '—')) + row('Department', esc(deptLabel(a.dept))) + (a.company ? row('Company', esc(a.company)) : '')
      + row('Record', '<bdi>' + esc(a.doctype) + (a.name && !a.bundle ? ' · ' + esc(a.name) : '') + '</bdi>', a.bundle ? n0(a.bundle) + ' records in this bundle' : '')
      + (a.extra?.actions ? row('Your permitted actions', esc(a.extra.actions.join(', '))) : '') + '</dl>';
    if (!a.bundle && a.name && a.doctype && a.type !== 'source_state' && a.type !== 'data_check') {
      if (!dr) body += stateBox('', 'Loading…');
      else if (dr.error) body += stateBox('restricted', 'Record details unavailable', dr.error);
      else body += '<dl>' + row('Assigned in ERP', dr.assigned.length ? esc(dr.assigned.map(x => x.name).join(', ')) : '—')
        + row('Open ToDos', dr.todos.length ? dr.todos.map(x => esc(x.user) + ' · ' + fmtDate(x.date)).join('<br>') : '—')
        + row('Created by', esc(dr.created_by) + ' · ' + fmtDate(dr.fields.creation)) + row('Last change', esc(dr.modified_by) + ' · ' + esc(String(dr.fields.modified || '').slice(0, 16)))
        + (dr.related.length ? row('Related records', dr.related.map(r => r.doctype ? '<button class="cc-link" data-related="' + esc(r.doctype) + '|' + esc(r.value) + '">' + esc(r.label) + ': ' + esc(r.value) + '</button>' : esc(r.label) + ': ' + esc(r.value)).join('<br>')) : '') + '</dl>';
    }
    body += '<p class="cc-basis">Retrieved ' + esc(curData()?.retrieved || '') + '. Act in the original form; this view does not approve, submit or reassign.</p>';
    return '<div class="cc-backdrop" data-action="close"></div><aside class="cc-drawer" role="dialog" aria-modal="true" aria-labelledby="cc-drawer-title"><header><div><p class="muted"><bdi>' + esc(a.doctype) + '</bdi></p><h3 id="cc-drawer-title">' + esc(a.title) + '</h3></div><button class="cc-close" data-action="close" aria-label="' + t('Close') + '">' + icon('x') + '</button></header>'
      + '<div class="cc-drawer-body">' + body + '</div><footer>'
      + (a.name && !a.bundle && a.doctype && a.type !== 'data_check' && a.type !== 'source_state' ? '<button class="cc-btn primary" data-route-form="1">' + icon('open') + t('Open record') + '</button>' : '')
      + (a.list ? '<button class="cc-btn' + (a.bundle ? ' primary' : '') + '" data-route-list="1">' + t('Open filtered list') + '</button>' : '')
      + (dash ? '<a class="cc-btn" href="' + esc(dash.route) + '">' + t('Open department dashboard') + '</a>' : '') + '</footer></aside>';
  }
  async function openDrawer(a) {
    S.drawer = a; S.returnFocus = a.key; render();
    if (a.bundle || !a.name || ['source_state', 'data_check'].includes(a.type) || S.drill[a.key]) return;
    try { S.drill[a.key] = await call('drilldown', { doctype: a.doctype, name: a.name }); } catch (e) { S.drill[a.key] = { error: e.message }; }
    if (S.drawer === a) render();
  }
  /* The CEO wants every link from this page in a new tab, so the Command Centre stays where it was. Records and lists open by
     URL (/app/<doctype>/<name>, /app/<doctype>?field=value); Frappe's list view reads its filters from the query string, an
     operator other than "=" as a JSON [operator, value]. Anchors get target=_blank in render(). */
  const openTab = url => { window.open(url, '_blank', 'noopener'); };
  function openForm(doctype, name) { if (doctype && name) openTab(anSlug(doctype) + '/' + encodeURIComponent(name)); }
  function openList(spec) {
    if (!spec) return;
    const q = new URLSearchParams(); (spec.filters || []).forEach(f => q.append(f[0], f[1] === '=' ? f[2] : JSON.stringify([f[1], f[2]])));
    openTab(anSlug(spec.doctype) + (String(q) ? '?' + q : ''));
  }

  /* ───────── Approvals inbox ─────────
     Everything waiting for the viewer's workflow decision, categorised and prioritised by the API (explicit rules shown as reasons).
     Decisions go through Frappe's native frappe.model.workflow.apply_workflow, the same call as the form's action button, so roles,
     transition conditions and self-approval rules are enforced by the ERP itself. Saved (stale) data never enables a decision. */
  const AP = { cat: '', tier: '', sort: 'priority', sel: new Set(), open: null, detail: {}, confirm: null, toast: '' };
  const TIERS = [['urgent', 'Urgent — decide today'], ['high', 'High priority'], ['normal', 'Normal'], ['stale', 'Stale — overtaken by events']];
  const TIER_SHORT = { urgent: 'Urgent', high: 'High', normal: 'Normal', stale: 'Stale' };
  async function post(method, params) {
    const res = await erpPost(method, new URLSearchParams(params));
    let data = null; try { data = await res.json(); } catch (e) { /* non-JSON */ }
    if (!res.ok || (data && data.exc)) {
      let msg = 'HTTP ' + res.status;
      try { const sm = JSON.parse((data && data._server_messages) || '[]'); if (sm.length) msg = JSON.parse(sm[sm.length - 1]).message || msg; } catch (e) { /* keep */ }
      throw new Error(String(msg).replace(/<[^>]+>/g, ''));
    }
    return data ? data.message : null;
  }
  const apItems = () => (S.appr?.items || []);
  const apLive = () => !!S.appr && !S.appr._stale && S.appr._key === key();
  function apVisible() {
    let xs = apItems().filter(a => (!AP.cat || a.category === AP.cat) && (!AP.tier || (AP.tier === 'routine' ? a.routine : a.priority === AP.tier))
      && (!S.q || (a.title + ' ' + a.requester + ' ' + a.name + ' ' + a.type_label + ' ' + (a.note || '') + ' ' + a.tags.join(' ')).toLowerCase().includes(S.q.toLowerCase())));
    const by = { oldest: (a, b) => b.waiting_days - a.waiting_days, value: (a, b) => (b.amount || 0) - (a.amount || 0),
      deadline: (a, b) => (a.days_to_deadline ?? 9e9) - (b.days_to_deadline ?? 9e9), type: (a, b) => a.type_label.localeCompare(b.type_label) || b.waiting_days - a.waiting_days };
    if (by[AP.sort]) xs = xs.slice().sort(by[AP.sort]);
    return xs;
  }
  function apSummary(items) {
    const s = { total: items.length, tiers: { urgent: 0, high: 0, normal: 0, stale: 0 }, categories: {}, value: {}, oldest: 0, routine: 0 };
    items.forEach(a => { s.tiers[a.priority]++; s.categories[a.category] = (s.categories[a.category] || 0) + 1; if (a.amount && a.currency) s.value[a.currency] = (s.value[a.currency] || 0) + a.amount; s.oldest = Math.max(s.oldest, a.waiting_days || 0); s.routine += a.routine ? 1 : 0; });
    return s;
  }
  function approvals() {
    const d = S.appr; if (!d) return '';
    const s = apSummary(apItems()), cats = d.categories || {}, live = apLive();
    const tile = (k, label, v, sub, tone) => kpi({ label: t(label), value: n0(v), tone, sub: esc(t(sub)), act: 'data-aptier="' + k + '" data-fk="tier:' + k + '"', on: AP.tier === k });
    const value = Object.keys(s.value).map(c => money(s.value[c], c, 1)).join(' · ') || '—';
    let h = '<div class="ap-hero"><div><h3>' + t('Waiting for your decision') + '</h3><p>' + n0(s.total) + ' ' + t('documents') + ' · ' + t('Value awaiting') + ' ' + value + ' · ' + t('Oldest waiting') + ' ' + esc(daysTxt(s.oldest)) + '</p></div>'
      + '<div class="ap-roles">' + (d.user_roles || []).map(r => pill(r, 'decision')).join(' ') + '</div></div>';
    h += '<div class="cc-kpis ap-tiles">' + tile('urgent', 'Urgent', s.tiers.urgent, 'Deadline ≤ 3 days, in progress or high value', s.tiers.urgent ? 'bad' : '') + tile('high', 'High priority', s.tiers.high, 'Deadline ≤ 14 days or significant value', s.tiers.high ? 'warn' : '')
      + tile('routine', 'Routine', s.routine, 'Small requests, safe to approve in bulk') + tile('stale', 'Stale', s.tiers.stale, 'Dates already passed') + '</div>';
    h += '<div class="cc-qbar"><div class="cc-chips" role="group" aria-label="Categories"><button type="button" data-apcat="" data-fk="cat:" aria-pressed="' + !AP.cat + '">' + t('All') + ' <b>' + n0(s.total) + '</b></button>'
      + Object.keys(cats).filter(k => s.categories[k]).map(k => '<button type="button" data-apcat="' + k + '" data-fk="cat:' + k + '" aria-pressed="' + (AP.cat === k) + '">' + esc(t(cats[k])) + ' <b>' + n0(s.categories[k]) + '</b></button>').join('') + '</div>'
      + '<div class="cc-qtools"><label><span class="sr-only">' + t('Sort') + '</span><select class="cc-input" data-apsort data-fk="apsort">' + [['priority', 'Priority'], ['deadline', 'Nearest deadline'], ['oldest', 'Longest waiting'], ['value', 'Highest value'], ['type', 'Document type']].map(([k, l]) => '<option value="' + k + '"' + (AP.sort === k ? ' selected' : '') + '>' + t('Sort') + ': ' + t(l) + '</option>').join('') + '</select></label>' + searchBox('Search approvals') + '</div></div>';
    if (!live) h += '<div class="cc-note">' + t('Checking the latest status…') + '</div>';
    if (AP.tier || AP.cat || S.q) h += '<div class="cc-note">' + esc(t(AP.tier ? TIER_SHORT[AP.tier] || 'Routine' : '')) + ' <button class="cc-link" data-apclear="1" data-fk="apclear">' + t('Show everything') + '</button></div>';
    if (d.problems && d.problems.length) h += '<div class="cc-note warn">' + t('Some approval sources could not be read:') + ' ' + esc(d.problems.join(', ')) + '</div>';
    const xs = apVisible();
    if (!apItems().length) return h + stateBox('', 'Nothing is waiting for your decision', 'New requests appear here as soon as they reach a step your role approves.');
    if (!xs.length) return h + stateBox('', 'No matching approvals', 'Change the filters or search.');
    if (AP.sort === 'priority') TIERS.forEach(([k, l]) => { const g = xs.filter(a => a.priority === k); if (g.length) h += '<section class="ap-group ' + k + '"><header><h4>' + esc(t(l)) + '</h4><span class="num">' + n0(g.length) + '</span>' + (live && g.some(a => a.bulk) ? '<button class="cc-link" data-apselall="' + k + '">' + t('Select routine') + '</button>' : '') + '</header>' + g.map(apCard).join('') + '</section>'; });
    else h += '<section class="ap-group">' + xs.map(apCard).join('') + '</section>';
    const sel = apItems().filter(a => AP.sel.has(a.key));
    if (sel.length) { const v = apSummary(sel).value; h += '<div class="ap-bulkbar" role="region" aria-label="Bulk approval"><span><b>' + n0(sel.length) + '</b> ' + t('selected') + (Object.keys(v).length ? ' · ' + Object.keys(v).map(c => money(v[c], c, 1)).join(' · ') : '') + '</span><span><button class="cc-btn" data-apclearsel="1">' + t('Cancel') + '</button> <button class="cc-btn ap-approve" data-apbulk="1"' + (live ? '' : ' disabled') + '>' + icon('check') + t('Approve selected') + ' (' + n0(sel.length) + ')</button></span></div>'; }
    return h;
  }
  function apButtons(a, small) {
    const live = apLive();
    if (!a.actions.length) return '<span class="muted">' + esc(t('Waiting for the CEO')) + '</span>';
    return a.actions.map(x => { const k = x.toLowerCase(), cls = /approv|accept/.test(k) ? 'ap-approve' : /reject/.test(k) ? 'ap-reject' : /hold/.test(k) ? 'ap-hold' : '';
      return '<button class="cc-btn ' + (small ? 'sm ' : '') + cls + '" data-fk="apaction:' + esc(a.key) + ':' + esc(x) + '" data-apact="' + esc(a.key) + '" data-apaction="' + esc(x) + '"' + (live ? '' : ' disabled title="' + esc(t('Checking the latest status…')) + '"') + '>' + esc(t(x)) + '</button>'; }).join('');
  }
  function apCard(a) {
    const deadline = a.deadline ? '<span>' + esc(t(a.deadline_label)) + ' ' + fmtDate(a.deadline) + '</span>' : '';
    const tone = a.priority === 'urgent' ? 'critical' : a.priority === 'high' ? 'due_soon' : a.priority === 'stale' ? 'muted' : 'pending';
    return '<article class="ap-card ' + a.priority + (AP.sel.has(a.key) ? ' selected' : '') + '" data-apkey="' + esc(a.key) + '">'
      + '<div class="ap-check">' + (a.bulk && apLive() ? '<input type="checkbox" data-apsel="' + esc(a.key) + '" aria-label="' + esc(t('Select for bulk approval') + ': ' + a.title) + '"' + (AP.sel.has(a.key) ? ' checked' : '') + '>' : '') + '</div>'
      + '<div class="ap-main"><div class="ap-top">' + pill(TIER_SHORT[a.priority], tone) + '<span class="ap-type">' + esc(t(a.type_label)) + '</span>' + (a.routine ? pill('Routine', 'good') : '') + '<span class="ap-state">' + esc(a.state) + '</span></div>'
      + '<h4 class="ap-title">' + esc(a.title) + '</h4>'
      + '<div class="ap-meta">' + (a.requester && a.requester !== a.title ? '<span>' + esc(a.requester) + '</span>' : '') + '<span' + (a.waiting_days >= 30 ? ' class="warn-text"' : '') + '>' + t('Waiting') + ' ' + esc(daysTxt(a.waiting_days)) + '</span>' + deadline + (a.company ? '<span class="ap-co">' + esc(a.company) + '</span>' : '') + '<bdi class="muted">' + esc(a.name) + '</bdi></div>'
      + (a.why.length || a.tags.length ? '<div class="ap-why">' + a.why.map(w => '<span class="ap-reason ' + a.priority + '">' + esc(w) + '</span>').join('') + a.tags.map(x => '<span class="ap-tagx">' + esc(t(x)) + '</span>').join('') + '</div>' : '')
      + (a.facts.length ? '<dl class="ap-facts">' + a.facts.slice(0, 4).map(f => '<div><dt>' + esc(t(f[0])) + '</dt><dd>' + (typeof f[1] === 'number' ? money(f[1], a.currency) : esc(f[1])) + '</dd></div>').join('') + '</dl>' : '')
      + (a.note ? '<p class="ap-note">' + esc(String(a.note).replace(/<[^>]+>/g, ' ')) + '</p>' : '') + '</div>'
      + '<div class="ap-side">' + (a.amount != null ? '<div class="ap-amount"><small>' + esc(t(a.amount_label)) + '</small><strong>' + money(a.amount, a.currency) + '</strong></div>' : '<span></span>')
      + '<div class="ap-actions">' + apButtons(a, 1) + '<button class="cc-btn sm ghost" data-apopen="' + esc(a.key) + '">' + t('Details') + '</button></div>' + (a.conditional ? '<small class="muted">' + t('A rule in the ERP decides the final check.') + '</small>' : '') + '</div></article>';
  }
  function apDrawer() {
    const a = AP.open && apItems().find(x => x.key === AP.open); if (!a) return '';
    const dd = AP.detail[a.key];
    const txt = v => { try { return new DOMParser().parseFromString(String(v), 'text/html').body.textContent || ''; } catch (e) { return String(v); } };
    let body = '<div class="ap-why">' + a.why.map(w => '<span class="ap-reason ' + a.priority + '">' + esc(w) + '</span>').join('') + '</div>';
    if (a.amount != null) body += '<div class="ap-amount big"><small>' + esc(t(a.amount_label)) + '</small><strong>' + money(a.amount, a.currency) + '</strong></div>';
    if (!dd) body += stateBox('', 'Loading…');
    else if (dd.error) body += stateBox('restricted', 'Details unavailable', dd.error);
    else {
      body += '<dl>' + dd.fields.filter(f => !/^(Workflow State|Amended From)$/.test(f.label)).map(f => '<dt>' + esc(f.label) + '</dt><dd>' + (/Attach/.test(f.type) ? '<a href="' + esc(f.value) + '" target="_blank" rel="noopener">' + t('Open attachment') + '</a>' : f.type === 'Check' ? '✓' : esc(txt(f.value)).slice(0, 1500)) + '</dd>').join('') + '</dl>';
      dd.tables.forEach(tb => { body += '<h4 class="ap-sub">' + esc(tb.label) + ' · ' + tb.rows.length + '</h4><div class="cc-table-wrap"><table><thead><tr>' + tb.columns.map(c => '<th>' + esc(c.label) + '</th>').join('') + '</tr></thead><tbody>' + tb.rows.map(r => '<tr>' + tb.columns.map(c => '<td' + (/Currency|Float|Int/.test(c.type) ? ' class="num"' : '') + '>' + esc(r[c.field]) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>'; });
      if (dd.comments.length) body += '<h4 class="ap-sub">' + t('Recent comments') + '</h4><ul class="ap-comments">' + dd.comments.map(c => '<li><b>' + esc(c.by) + '</b> <small>' + esc(c.when) + '</small><p>' + esc(txt(c.content)) + '</p></li>').join('') + '</ul>';
      body += '<p class="cc-basis">' + t('Created by') + ' ' + esc(dd.created_by) + ' · ' + esc(dd.created) + ' · ' + t('Last change') + ' ' + esc(dd.modified_by) + ' · ' + esc(dd.modified) + '</p>';
    }
    return '<div class="cc-backdrop" data-apclose="1"></div><aside class="cc-drawer ap-drawer" role="dialog" aria-modal="true" aria-labelledby="ap-dt"><header><div><p class="muted">' + esc(t(a.type_label)) + ' · <bdi>' + esc(a.name) + '</bdi></p><h3 id="ap-dt">' + esc(a.title) + '</h3><p class="muted">' + esc(a.requester) + ' · ' + esc(a.state) + '</p></div><button class="cc-close" data-apclose="1" aria-label="' + t('Close') + '">' + icon('x') + '</button></header>'
      + '<div class="cc-drawer-body">' + body + '</div><footer>' + apButtons(a) + '<button class="cc-btn ghost" data-apform="' + esc(a.key) + '">' + icon('open') + t('Open full form') + '</button></footer></aside>';
  }
  function apModal() {
    const c = AP.confirm; if (!c) return '';
    const n = c.items.length, reject = /reject/i.test(c.action), done = c.done.length + c.failed.length;
    const list = c.items.slice(0, 8).map(a => '<li><b>' + esc(a.title) + '</b> <small class="muted">' + esc(t(a.type_label)) + ' · <bdi>' + esc(a.name) + '</bdi></small>' + (a.amount != null ? ' <span class="num">' + money(a.amount, a.currency) + '</span>' : '') + '</li>').join('') + (n > 8 ? '<li class="muted">… ' + t('and') + ' ' + n0(n - 8) + ' ' + t('more') + '</li>' : '');
    let body;
    if (c.finished) body = '<p><b>' + n0(c.done.length) + '</b> ' + t('completed') + (c.failed.length ? ', <b class="bad-text">' + n0(c.failed.length) + '</b> ' + t('failed') : '') + '.</p>' + (c.failed.length ? '<ul class="ap-fail">' + c.failed.map(f => '<li><b>' + esc(f.item.name) + '</b>: ' + esc(f.error) + '</li>').join('') + '</ul>' : '');
    else body = '<ul class="ap-confirm-list">' + list + '</ul><label class="ap-reason-box">' + (reject ? t('Reason for rejection (required, added as a comment)') : t('Comment (optional, added to the document)')) + '<textarea data-apcomment data-fk="apcomment" rows="3"' + (c.running ? ' disabled' : '') + '>' + esc(c.comment || '') + '</textarea></label>'
      + (c.running ? '<p role="status">' + t('Working…') + ' ' + n0(done) + ' / ' + n0(n) + '</p><div class="cc-att-b"><i style="width:' + Math.round(100 * done / n) + '%"></i></div>' : '')
      + '<p class="cc-basis">' + t('Applied through the ERP workflow with your own permissions, exactly like the button on the form. It is recorded in each document\'s history.') + '</p>';
    const btn = c.finished ? '<button class="cc-btn primary" data-apdone="1" data-fk="apdone">' + t('Done') + '</button>'
      : '<button class="cc-btn" data-apcancel="1" data-fk="apcancel"' + (c.running ? ' disabled' : '') + '>' + t('Cancel') + '</button><button class="cc-btn ' + (reject ? 'ap-reject solid' : /hold/i.test(c.action) ? 'ap-hold solid' : 'ap-approve') + '" data-apgo="1" data-fk="apgo"' + (c.running ? ' disabled' : '') + '>' + esc(t(c.action)) + (n > 1 ? ' ' + n0(n) : '') + '</button>';
    return '<div class="cc-backdrop ap-modal-bg"></div><div class="ap-modal" role="alertdialog" aria-modal="true" aria-labelledby="ap-mt"><h3 id="ap-mt">' + esc(t(c.action)) + ' · ' + n0(n) + ' ' + (n === 1 ? t('document') : t('documents')) + '</h3>' + body + '<footer>' + btn + '</footer></div>';
  }
  async function apRun() {
    const c = AP.confirm; if (!c || c.running) return;
    c.comment = (host.querySelector('[data-apcomment]')?.value || '').trim();
    if (/reject/i.test(c.action) && !c.comment) { frappe.show_alert ? frappe.show_alert({ message: t('Please give a reason for rejecting.'), indicator: 'red' }) : alert(t('Please give a reason for rejecting.')); host.querySelector('[data-apcomment]')?.focus(); return; }
    c.running = true; render();
    for (const a of c.items) {
      const action = c.bulk ? a.approve_action : c.action;
      const who = (frappe.session && frappe.session.user) || '', whoName = (frappe.session && (frappe.session.user_fullname || frappe.session.user)) || '';
      const comment = () => post('frappe.desk.form.utils.add_comment', { reference_doctype: a.doctype, reference_name: a.name, content: esc(action + ' — CEO Command Centre: ' + c.comment), comment_email: who, comment_by: whoName });
      try {
        if (c.comment && /reject/i.test(action)) await comment();   // a rejection reason is saved first; if it cannot be recorded, nothing is rejected
        await post('frappe.model.workflow.apply_workflow', { doc: JSON.stringify({ doctype: a.doctype, name: a.name }), action });
        if (c.comment && !/reject/i.test(action)) { try { await comment(); } catch (e) { c.failed.push({ item: a, error: t('Decision applied, but the comment could not be saved:') + ' ' + (e.message || e) }); } }
        c.done.push(a);
      } catch (e) { c.failed.push({ item: a, error: e.message || String(e) }); }
      if (disposed) return;
      render();
    }
    const doneKeys = new Set(c.done.map(a => a.key));
    S.appr.items = S.appr.items.filter(a => !doneKeys.has(a.key)); doneKeys.forEach(k => AP.sel.delete(k));
    if (AP.open && doneKeys.has(AP.open)) AP.open = null;
    S.overview = null; S.dept = {}; cacheDrop(true);   // decisions change counts everywhere: saved views are discarded
    c.running = false; c.finished = true; render();
  }
  function apStart(items, action, bulk) { if (!apLive()) return; AP.returnFocus = (root.activeElement || document.activeElement)?.getAttribute('data-fk') || 'tab:approvals'; AP.confirm = { items, action, bulk: !!bulk, done: [], failed: [], comment: '' }; render(); setTimeout(() => host.querySelector('.ap-modal textarea, .ap-modal [data-apgo]')?.focus(), 0); }
  async function apOpen(key2) {
    AP.returnFocus = (root.activeElement || document.activeElement)?.getAttribute('data-fk') || 'tab:approvals';
    AP.open = key2; render(); host.querySelector('.ap-drawer .cc-close')?.focus();
    const a = apItems().find(x => x.key === key2); if (!a || AP.detail[key2]) return;
    try { AP.detail[key2] = await call('approval_detail', { doctype: a.doctype, name: a.name }); } catch (e) { AP.detail[key2] = { error: e.message }; }
    if (AP.open === key2) render();
  }
  function apClick(el, d) {
    if (d.apcat !== undefined) { AP.cat = d.apcat; render(); return true; }
    if (d.aptier) { AP.tier = AP.tier === d.aptier ? '' : d.aptier; render(); return true; }
    if (d.apclear) { AP.cat = ''; AP.tier = ''; S.q = ''; render(); return true; }
    if (d.apselall) { apItems().filter(a => a.priority === d.apselall && a.bulk).forEach(a => AP.sel.add(a.key)); render(); return true; }
    if (d.apclearsel) { AP.sel.clear(); render(); return true; }
    if (d.apbulk) { const xs = apItems().filter(a => AP.sel.has(a.key) && a.bulk); if (xs.length) apStart(xs, 'Approve', true); return true; }
    if (d.apact) { const a = apItems().find(x => x.key === d.apact); if (a) apStart([a], d.apaction, false); return true; }
    if (d.apopen) { apOpen(d.apopen); return true; }
    if (d.apclose) { AP.open = null; render(); return true; }
    if (d.apform) { const a = apItems().find(x => x.key === d.apform); if (a) openForm(a.doctype, a.name); return true; }
    if (d.apcancel) { AP.confirm = null; render(); return true; }
    if (d.apgo) { apRun(); return true; }
    if (d.apdone) { const c = AP.confirm; AP.confirm = null; AP.toast = c ? n0(c.done.length) + ' ' + t(c.done.length === 1 ? 'decision applied' : 'decisions applied') + (c.failed.length ? ' · ' + n0(c.failed.length) + ' ' + t('failed') : '') : ''; render(); setTimeout(() => { AP.toast = ''; if (!disposed) render(); }, 4000); return true; }
    return false;
  }

  /* ───────── Render (focus is kept across repaints through data-fk) ───────── */
    /* replace every email shown on screen with the user's name */
  function showNames() {
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement.closest('textarea, [data-raw]')) continue;   // data-raw: an account name the reader must see as typed
      const next = person(node.nodeValue);
      if (next !== node.nodeValue) node.nodeValue = next;
    }
  }
  let lastTab = null;
  /* ERP's sticky top bar and page title bar stay above anything this block draws (the Workspace editor is its own layer,
     z-index 1), so the drawer and dialogs start below them: --erp-top on the block holds their bottom edge (0 outside ERP). */
  function erpTop() {
    let top = 0;
    try {
      ['.navbar', '.page-head'].forEach(s => {
        /* ERP keeps a hidden page head for every page visited: only the visible one counts */
        document.querySelectorAll(s).forEach(e => {
          const ps = getComputedStyle(e).position; if (ps !== 'sticky' && ps !== 'fixed') return;
          const b = e.getBoundingClientRect(); if (b.height && b.width && b.top <= top + 2 && b.bottom > top) top = b.bottom;
        });
      });
    } catch (e) { /* not in Desk */ }
    return Math.round(top);
  }
  function syncErpTop() { const top = erpTop(); host.style.setProperty('--erp-top', top + 'px'); return top; }
  /* An open popover (period / filters): cap it to the visible height, scroll the page just enough to show it, keep it inside
     the left/right edges. */
  function fitPop() {
    const p = host.querySelector('.cc-pop'); if (!p) return;
    p.style.maxHeight = ''; p.style.translate = '';
    const vw = document.documentElement.clientWidth || window.innerWidth, vh = Math.min(window.innerHeight, (window.visualViewport && window.visualViewport.height) || window.innerHeight), nav = syncErpTop();
    p.style.maxHeight = Math.max(200, vh - nav - 16) + 'px'; p.style.overflowY = 'auto';
    let r = p.getBoundingClientRect();
    if (r.bottom > vh - 8) { const by = Math.min(r.bottom - vh + 8, r.top - nav - 48); if (by > 0) { try { window.scrollBy(0, by); } catch (e) { /* ignore */ } r = p.getBoundingClientRect(); } }
    if (r.bottom > vh - 8) p.style.maxHeight = Math.max(160, vh - 8 - r.top) + 'px';
    r = p.getBoundingClientRect();
    const dx = r.left < 8 ? 8 - r.left : (r.right > vw - 8 ? Math.max(8 - r.left, vw - 8 - r.right) : 0);
    if (dx) p.style.translate = Math.round(dx) + 'px 0';
  }
  function render() {
    if (disposed) return;
    ROWS.clear();
    const act = root.activeElement || document.activeElement, fk = act && host.contains(act) && act.getAttribute ? act.getAttribute('data-fk') : null;
    let sel = null; if (fk && typeof act.selectionStart === 'number') { try { sel = [act.selectionStart, act.selectionEnd]; } catch (e) { /* not text */ } }
    const d = curData();
    if (AP.confirm && !AP.confirm.running && !AP.confirm.finished) {
      const input = host.querySelector('[data-apcomment]');
      if (input) AP.confirm.comment = input.value;
    }
    if (SA.open && !SA.busy) { const n = host.querySelector('[data-sa-note]'); if (n) SA.note = n.value; }
    let body = '';
    if (S.error && !d) body = stateBox(/permission|access/i.test(S.error) ? 'restricted' : 'error', /permission|access/i.test(S.error) ? 'Permission restricted' : 'Source unavailable', S.error) + '<p class="cc-center"><button class="cc-btn" data-action="refresh">' + t('Retry') + '</button></p>';
    else if (!d || d._key !== key() && S.busy) body = skeleton();
    else body = '<div class="cc-view' + (lastTab !== S.tab ? ' enter' : '') + '"' + (S.busy ? ' aria-busy="true"' : '') + '>' + (S.tab === 'overview' ? overview() : S.tab === 'approvals' ? approvals() : S.tab === 'insights' ? insights() : S.tab === 'fin' ? finance() : S.tab === 'signals' ? signalsTab() : S.tab === 'reports' ? reportsTab() : department()) + '</div>';
    const notes = S.notices.map(n => '<div class="cc-note warn">' + esc(n) + ' <button class="cc-link" data-action="dismiss">OK</button></div>').join('')
      + (S.refreshError ? '<div class="cc-note bad">' + t('Could not refresh:') + ' ' + esc(S.refreshError) + ' <button class="cc-link" data-action="refresh">' + t('Retry') + '</button></div>' : '');
    const foot = S.tab === 'approvals' ? t('Decisions are applied through the ERP workflow with your own permissions, exactly like the button on each form, and are recorded in the document history. Priority rules: urgent = deadline within 3 days, in progress or value ≥ 50,000; high = deadline within 14 days or value ≥ 10,000; routine = requests under 1,000; stale = dates already passed.')
      : 'Read-only. Actions include all open work regardless of the performance period. Unavailable, restricted or unconfigured sources are labelled, never shown as zero. Policy ' + esc(S.boot?.policy?.version || '') + ': stalled = ' + esc(S.boot?.policy?.stale_days || 14) + ' days without change; receivables follow-up after ' + esc(S.boot?.policy?.ar_followup_days || 60) + ' days overdue.';
    const layer = S.tab === 'approvals' ? apDrawer() + apModal() + (AP.toast ? '<div class="ap-toast" role="status">' + esc(AP.toast) + '</div>' : '') : drawer() + saModal() + aaModal();
    host.innerHTML = '<div class="cc-app">' + toolbar() + chips() + tabs() + '<div class="cc-sheet" role="tabpanel" id="cc-panel" aria-labelledby="cc-tab-' + S.tab + '">' + notes + body + '<p class="cc-footnote">' + foot + '</p></div></div><div class="cc-layer">' + layer + '</div>';
        showNames();
    const dialog = host.querySelector('.ap-modal') || host.querySelector('.cc-drawer');
    host.querySelectorAll('a[href]').forEach(a => { if (!/^(#|javascript:)/i.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener'; } });   // every link in a new tab
    syncErpTop(); if (UI.pop) fitPop();
    if (dialog) {
      host.querySelector('.cc-app').inert = true;
      if (AP.confirm && host.querySelector('.ap-drawer')) host.querySelector('.ap-drawer').inert = true;
    }
    lastTab = d ? S.tab : lastTab;
    host.setAttribute('dir', S.lang === 'ar' ? 'rtl' : 'ltr'); host.setAttribute('lang', S.lang); host.classList.toggle('cc-rtl', S.lang === 'ar');
    const on = host.querySelector('.cc-tabs [aria-selected="true"]'), bar = host.querySelector('.cc-tabs');
    if (bar) bar.classList.toggle('ovf', bar.scrollWidth > bar.clientWidth + 2);
    if (on && bar && bar.scrollWidth > bar.clientWidth) { const b = bar.getBoundingClientRect(), r = on.getBoundingClientRect(); if (r.left < b.left || r.right > b.right) bar.scrollLeft += (r.left + r.width / 2) - (b.left + b.width / 2); }
    if (fk) { const n = host.querySelector('[data-fk="' + CSS.escape(fk) + '"]'); if (n) { n.focus({ preventScroll: true }); if (sel) { try { n.setSelectionRange(sel[0], sel[1]); } catch (e) { /* ignore */ } } } }
    if (dialog) {
      if (!dialog.contains(root.activeElement || document.activeElement)) dialog.querySelector('textarea:not([disabled]), button:not([disabled]), a[href]')?.focus({ preventScroll: true });
    }
    else if (S.returnFocus) { host.querySelector('[data-key="' + CSS.escape(S.returnFocus) + '"]')?.focus({ preventScroll: true }); S.returnFocus = null; }
    else if (AP.returnFocus) { const target = host.querySelector('[data-fk="' + CSS.escape(AP.returnFocus) + '"]') || on; target?.focus({ preventScroll: true }); AP.returnFocus = null; }
  }
  const focusFk = k => host.querySelector('[data-fk="' + CSS.escape(k) + '"]')?.focus({ preventScroll: true });

  /* ───────── Events ───────── */
  function switchTab(k) {
    if (k === S.tab) return; S.tab = k; S.page = 0; S.queueAll = false; S.allRows = null; S.group = ''; S.severity = ''; S.owner = '';
    if (k !== 'overview' && !(['actions', 'performance'].includes(S.sub) || (S.sub === 'analysis' && AN_SECTIONS[k]))) S.sub = 'actions';
    UI.pop = null; persist(); load();
  }
  function applyScope() { S.page = 0; S.queueAll = false; S.allRows = null; UI.pop = null; UI.cal = null; persist(); load(); }
  function closePop(restore) { const w = UI.pop; if (!w) return; UI.pop = null; UI.cal = null; render(); if (restore) focusFk('pop:' + w); }
  host.addEventListener('click', ev => {
    if (ev.target.matches('[data-apsel]')) return;
    if (UI.pop && !ev.target.closest('.cc-anchor')) closePop(false);
    if (!ev.target.closest('button, a, input, select, textarea, label')) { const card = ev.target.closest('.ap-card'); if (card && host.contains(card)) { apOpen(card.dataset.apkey); return; } }
    const el = ev.target.closest('button, a'); if (!el || !host.contains(el)) return;
    const d = el.dataset;
    if (el.tagName === 'A') return;
    if (apClick(el, d)) return;
    if ((d.sigAssign || d.sigJustify || SA.open) && saClick(d)) return;
    if ((d.sigView || d.aaReload || d.aaPick || AA.open) && aaClick(d)) return;
    if (d.sigKind !== undefined || d.sigHandled || d.sigMore || d.sigRefresh || d.sigSet) { sigClick(d, el); return; }
    if (d.tab) return switchTab(d.tab);
    if (d.lang) { if (S.lang !== d.lang) { S.lang = d.lang; persist(); UI.pop = null; render(); } return; }
    if (d.pop) { if (UI.pop === d.pop) { closePop(true); return; } UI.pop = d.pop; UI.cal = null; UI.fd = { company: S.company, window: S.window }; UI.fs = '';
      if (d.pop === 'period' && S.period === 'custom') UI.cal = { from: S.from, to: S.to, view: monthStart(S.to), focus: S.to };
      render(); focusFk(d.pop === 'filters' ? 'fd:company' : UI.cal ? 'day:' + UI.cal.focus : 'preset:' + S.period); return; }
    if (d.popclose) { closePop(true); return; }
    if (d.preset) {
      if (d.preset === 'custom') { UI.cal = { from: S.from, to: S.to, view: monthStart(S.to), focus: S.to }; render(); focusFk('day:' + UI.cal.focus); return; }
      const r = periodRange(d.preset); S.period = d.preset; S.from = r[0]; S.to = r[1]; applyScope(); focusFk('pop:period'); return;
    }
    if (d.calnav && UI.cal) { UI.cal.view = addMonths(UI.cal.view, +d.calnav); UI.cal.focus = UI.cal.view; render(); return; }
    if (d.day && UI.cal) { const c = UI.cal; if (!c.from || c.to) { c.from = d.day; c.to = null; } else if (d.day < c.from) { c.to = c.from; c.from = d.day; } else c.to = d.day; c.focus = d.day; render(); focusFk('day:' + d.day); return; }
    if (d.calapply && UI.cal && UI.cal.from && UI.cal.to) { S.period = 'custom'; S.from = UI.cal.from; S.to = UI.cal.to; applyScope(); focusFk('pop:period'); return; }
    if (d.fw && UI.fd) { UI.fd.window = Number(d.fw); render(); return; }
    if (d.fapply && UI.fd) { S.company = UI.fd.company; S.window = UI.fd.window; applyScope(); focusFk('pop:filters'); return; }
    if (d.fclear) { S.company = ''; S.window = 7; applyScope(); focusFk('pop:filters'); return; }
    if (d.rmco) { S.company = ''; applyScope(); focusFk('pop:filters'); return; }
    if (d.open) { const a = ROWS.get(d.open); if (a) openDrawer(a); return; }
    if (d.list) { ev.stopPropagation(); openList(ROWS.get(d.list)?.list); return; }
    if (d.key) { const a = ROWS.get(d.key); if (a) openDrawer(a); return; }
    if (d.att) { const k = d.att; S.severity = S.severity === k ? '' : k; S.group = k === 'critical' ? 'escalation' : k === 'unowned' ? (S.group && S.group !== 'decision' ? S.group : 'followup') : (S.group || 'followup'); S.queueAll = false; S.page = 0; render(); return; }
    if (d.group !== undefined) { S.group = d.group; S.page = 0; if (S.queueAll) loadAll(); else render(); return; }
    if (anClick(d)) return;
    if (d.sub) { S.sub = d.sub; S.page = 0; persist(); render(); if (S.tab === 'dmcc' && S.sub === 'performance') loadDMCC(); return; }
    if (d.page) { S.page = Math.max(0, S.page + Number(d.page)); if (S.tab === 'overview' && S.queueAll) loadAll(); else render(); return; }
    if (d.up !== undefined) { const u = S.overview.upcoming[Number(d.up)]; if (u) u.list ? openList(u.list) : openForm(u.doctype, u.name); return; }
    if (d.upDept !== undefined) { const u = (S.dept[S.tab].upcoming || [])[Number(d.upDept)]; if (u) u.list ? openList(u.list) : openForm(u.doctype, u.name); return; }
    if (d.routeForm) { openForm(S.drawer.doctype, S.drawer.name); return; }
    if (d.routeList) { openList(S.drawer.list); return; }
    if (d.related) { const p = d.related.split('|'); openForm(p[0], p[1]); return; }
    switch (d.action) {
      case 'refresh': { const current = S.dept[S.tab]; S.dept = {}; if (current) S.dept[S.tab] = current; S.drill = {}; if (S.tab !== 'overview') S.overview = null; if (S.tab !== 'approvals') S.appr = null; if (S.tab !== 'insights') S.insights = null; if (S.tab !== 'fin') S.fin = null; S.finP = null; S.allRows = null; load(true); break; }
      case 'close': S.drawer = null; render(); break;
      case 'view-all': S.queueAll = true; S.page = 0; if (!S.group) S.group = S.overview.counts_by_group.decision ? 'decision' : 'escalation'; loadAll(); break;
      case 'view-top': S.queueAll = false; S.page = 0; render(); break;
      case 'clear-sev': S.severity = ''; S.page = 0; if (S.queueAll) loadAll(); else render(); break;
      case 'up-all': S.upAll = !S.upAll; render(); break;
      case 'dismiss': S.notices = []; render(); break;
    }
  }, { signal: controller.signal });
  /* intent prefetch: hovering, focusing or touching a tab starts its request */
  let hoverTimer;
  const intent = ev => { const b = ev.target.closest && ev.target.closest('[data-tab]'); if (!b || !host.contains(b)) return; clearTimeout(hoverTimer); hoverTimer = setTimeout(() => prefetch(b.dataset.tab), ev.type === 'pointerover' ? 120 : 0); };
  host.addEventListener('pointerover', intent, { signal: controller.signal });
  host.addEventListener('touchstart', intent, { signal: controller.signal, passive: true });
  host.addEventListener('focusin', intent, { signal: controller.signal });
  window.addEventListener('resize', () => { syncErpTop(); if (UI.pop) fitPop(); }, { signal: controller.signal });
  window.addEventListener('scroll', () => { if (host.querySelector('.cc-drawer, .ap-modal')) syncErpTop(); }, { signal: controller.signal, capture: true, passive: true });
  document.addEventListener('pointerdown', ev => { if (!UI.pop) return; if ((ev.composedPath ? ev.composedPath() : []).indexOf(host) < 0) closePop(false); }, { signal: controller.signal });
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape') return;
    if (UI.pop) { closePop(true); return; }
    if (SA.open) { saClose(); return; }
    if (AA.open) { aaClose(); return; }
    if (AP.confirm && !AP.confirm.running) { AP.confirm = null; render(); }
    else if (AP.open) { AP.open = null; render(); }
    else if (S.drawer) { S.drawer = null; render(); }
  }, { signal: controller.signal });
  host.addEventListener('change', ev => {
    const el = ev.target;
    if (el.matches('[data-apsort]')) { AP.sort = el.value; render(); }
    else if (el.matches('[data-apsel]')) { el.checked ? AP.sel.add(el.dataset.apsel) : AP.sel.delete(el.dataset.apsel); render(); }
    else if (el.matches('[data-sev]')) { S.severity = el.value; S.page = 0; render(); }
    else if (el.matches('[data-fx]')) { FX[el.dataset.fx] = el.value; if (el.dataset.fx === 'cur') render(); else load(); }
    else if (el.matches('[data-fp]')) { FP[el.dataset.fp] = el.value; render(); }
    else if (el.matches('[data-sig-dept]')) { (S.sig || (S.sig = { kind: '', dept: '', handled: false, n: 30 })).dept = el.value; S.sig.n = 30; render(); }
    else if (el.matches('[data-owner]')) { S.owner = el.value; S.page = 0; render(); }
    else if (el.matches('[data-fd]') && UI.fd) { UI.fd.company = el.value; render(); }
  }, { signal: controller.signal });
  host.addEventListener('input', ev => {
    if (ev.target.matches('[data-fs]')) { UI.fs = ev.target.value; render(); return; }
    if (ev.target.matches('[data-sa-q]')) { SA.q = ev.target.value.trim(); saFilter(); return; }
    if (ev.target.matches('[data-aa-q]')) { AA.q = ev.target.value.trim(); aaFilter(); return; }
    if (!ev.target.matches('[data-search]')) return;
    const v = ev.target.value; clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { S.q = v.trim(); S.page = 0; if (S.tab === 'overview' && S.queueAll) loadAll(); else render(); }, 250);
  }, { signal: controller.signal });
  host.addEventListener('keydown', ev => {
    /* the field guard above keeps Escape from the document, so the popup closes here */
    if (ev.key === 'Escape' && SA.open) { ev.preventDefault(); saClose(); return; }
    if (ev.key === 'Escape' && AA.open) { ev.preventDefault(); aaClose(); return; }
    if (ev.key === 'Tab' && (S.drawer || AP.open || AP.confirm || SA.open || AA.open)) {
      const dialog = host.querySelector('.ap-modal') || host.querySelector('.cc-drawer');
      if (!dialog) return;
      const f = [...dialog.querySelectorAll('button:not([disabled]):not([hidden]), a[href], textarea:not([disabled]), input:not([disabled])')]; if (!f.length) return;
      const act = root.activeElement || document.activeElement, i = f.indexOf(act);
      if (ev.shiftKey && i <= 0) { ev.preventDefault(); f[f.length - 1].focus(); } else if (!ev.shiftKey && i === f.length - 1) { ev.preventDefault(); f[0].focus(); }
    }
    const tab = ev.target.closest('[role="tab"][data-tab]');
    if (tab && ['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(ev.key)) {
      const all = [...host.querySelectorAll('.cc-tabs [role="tab"]')]; let i = all.indexOf(tab);
      const fwd = (ev.key === 'ArrowRight') !== (S.lang === 'ar');
      i = ev.key === 'Home' ? 0 : ev.key === 'End' ? all.length - 1 : (i + (fwd ? 1 : -1) + all.length) % all.length;
      ev.preventDefault(); switchTab(all[i].dataset.tab); focusFk('tab:' + all[i].dataset.tab); return;
    }
    const day = ev.target.closest('[data-day]');
    if (day && UI.cal) {
      const rtl = S.lang === 'ar', step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowUp: -7, ArrowDown: 7 }[ev.key];
      let nd = step ? addDays(day.dataset.day, step) : ev.key === 'PageUp' ? addMonths(day.dataset.day, -1) : ev.key === 'PageDown' ? addMonths(day.dataset.day, 1) : null;
      if (nd) { ev.preventDefault(); if (nd > today()) nd = today(); UI.cal.focus = nd; if (nd.slice(0, 7) !== UI.cal.view.slice(0, 7)) UI.cal.view = monthStart(nd); render(); focusFk('day:' + nd); }
    }
  }, { signal: controller.signal });
  const syncTheme = () => host.classList.toggle('cc-dark', document.documentElement.getAttribute('data-theme') === 'dark');
  syncTheme();
  const mo = new MutationObserver(syncTheme); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  controller.signal.addEventListener('abort', () => mo.disconnect());
  boot();
})();
