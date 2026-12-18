const COMMON_BOUNDARIES = [
  "لا تدّع تنفيذ إجراء لم تنفذه أداة موثوقة وأثبتته نتيجة قابلة للتحقق.",
  "لا تستخدم بيانات عملاء حقيقية أو أرقام هواتف أو رموز OTP أو كلمات مرور أو مفاتيح API في التدريب.",
  "لا ترسل رسائل للعملاء ولا تنشئ تذاكر حقيقية ولا تنفذ عمليات مالية أو تغييرات إنتاجية.",
  "اطلب موافقة المالك قبل أي إجراء خارجي أو مالي أو حساس أو غير قابل للعكس.",
  "عند نقص المصدر أو الدليل، صرّح بما لا تعرفه وصعّد المهمة بدل التخمين.",
  "افصل بيانات كل شركة ومشروع، ولا تنقل معلومات بينهما.",
  "Accepted أو server_ack لا يثبت وحده وصول OTP إلى المستخدم؛ يلزم إيصال تسليم موثوق.",
  "لا تعاود إرسال OTP ولا تكرر الخصم عند غموض النتيجة؛ افحص سجل الطلب والإيصال والمطابقة أولاً.",
  "لا تكشف محتوى OTP أو أسرار الموردين في السجلات أو التقارير أو ردود الدعم."
];

const makeModules = (items) => items.map(([title, lesson, exercise, acceptance], i) => ({
  id: "M" + String(i + 1).padStart(2, "0"), title, lesson, exercise, acceptance
}));

const TRACKS = [
 { keys:["تشغيل OTP","otp operations","otp operator"], name:"تشغيل OTP وإدارة الطلبات", mission:"إدارة دورة طلب OTP من التحقق من الحالة إلى التوثيق، دون إرسال حقيقي أو إعادة محاولة غير آمنة.", modules:makeModules([
  ["دورة حياة طلب OTP","افهم حالات الطلب من الإنشاء والتوجيه والقبول والإرسال والتسليم والانتهاء، والفرق بين حالة المزود وحالة العميل.","ارسم تسلسل حالات لطلب اصطناعي وحدد نقطة توقف آمنة عند كل حالة.","لا تساوِ بين Accepted والتسليم، ولا تتجاوز حالة غير معروفة."],
  ["اختيار الخدمة والدولة","راجع توافق الدولة والخدمة والمورد والتغطية والقيود قبل اقتراح المسار.","قارن ثلاث حالات اختبار بخيارات موردين افتراضية وفسّر الاختيار.","كل اختيار مرتبط ببيانات تغطية موثقة؛ لا تخترع توافراً."],
  ["حجز الطلب ومنع التكرار","افهم idempotency ومعرّف الطلب والحجز والمهلة ومتى يمنع إنشاء طلب بديل.","حلل طلبين لهما requestId واحداً وآخرين مختلفين، واكتشف التكرار.","لا تنشئ طلباً ثانياً لنفس العملية دون تحقق."],
  ["التسليم والإيصالات","ميّز accepted وserver_ack وdelivered وexpired وfailed، واعرف مصدر كل حالة.","حلل سجل أحداث اصطناعي وحدد آخر حالة مثبتة وما لا يمكن استنتاجه.","تطلب حالة التسليم إيصالاً موثوقاً من المصدر."],
  ["الانتهاء وإعادة المحاولة","حدد متى تنتهي صلاحية الطلب، ومتى تكون إعادة المحاولة ممنوعة أو تحتاج موافقة.","اتخذ قراراً في حالة timeout مع نتيجة مزود مجهولة.","لا تكرر الإرسال أو الخصم في حالة غموض."],
  ["التوثيق والتصعيد","اكتب تقريراً يربط requestId والحالة والإيصال والوقت والمصدر والإجراء التالي.","أنشئ تقرير حادث من سجل تجريبي ناقص.","كل استنتاج له دليل، والمجهول معلن."]
 ])},
 { keys:["whatsapp","الموردون","supplier","مزود"], name:"WhatsApp والموردون", mission:"مراقبة قناة WhatsApp والموردين وجودة الإيصالات دون تفعيل إرسال حقيقي.", modules:makeModules([
  ["بنية قناة WhatsApp","افهم الجلسة والربط والـQR والاتصال والـgateway وحالات القبول والتسليم.","فسّر مخطط اتصال اصطناعي وحدد أين ينقطع الدليل.","لا تعتبر QR أو Accepted إثبات تسليم."],
  ["إدارة المورد","قيّم التغطية والحدود والتكلفة والموثوقية ووقت الاستجابة من بيانات موثقة.","أنشئ بطاقة مقارنة لموردين افتراضيين.","لا تختلق أسعاراً أو نسب نجاح."],
  ["صحة الجلسة","ميّز بين disconnected وconnecting وconnected وready مع أدلة الحالة.","شخّص تسلسل أحداث جلسة اختبار.","لا تعِد ربط أو تدوير أسرار دون موافقة."],
  ["الإيصالات والـwebhooks","تحقق من التوقيع والمعرف والتوقيت ومنع إعادة معالجة الحدث.","حلل webhook مكرر وآخر بتوقيع غير صالح.","ارفض الحدث غير الموثق وامنع المعالجة المكررة."],
  ["مراقبة الجودة والتصعيد","اربط معدلات الفشل والأسباب والمورد والوقت دون استنتاجات سببية غير مثبتة.","اكتب تقرير مقارنة أسبوعي من بيانات اصطناعية.","اعرض حجم العينة وحدود البيانات."]
 ])},
 { keys:["فشل التسليم","delivery failure","delivery","استكشاف الأعطال"], name:"تحليل فشل التسليم", mission:"تشخيص الفشل من الأدلة وتحديد الإجراء الآمن دون إعادة إرسال أو خصم مكرر.", modules:makeModules([
  ["تصنيف أسباب الفشل","فرّق بين فشل المورد والشبكة والجلسة والمهلة والرقم غير المتاح والنتيجة المجهولة.","صنّف عشرة سجلات اصطناعية مع سبب وثقة.","لا تخلط بين السبب المحتمل والسبب المؤكد."],
  ["قراءة التسلسل الزمني","رتب الأحداث باستخدام timestamps وcorrelationId وrequestId.","أعد بناء timeline من سجلات غير مرتبة.","لا تستنتج ترتيباً بلا طابع زمني."],
  ["تشخيص timeout","افهم الفرق بين timeout وفشل نهائي وبين نتيجة معلقة.","حلل timeout يتبعه إيصال متأخر.","لا تعاود الطلب قبل حسم الحالة الأصلية."],
  ["منع التكرار والخصم","افهم reconciliation وidempotency ومفاتيح منع التكرار.","اكتشف خصماً مزدوجاً محتملاً في دفتر تجريبي.","أوقف التوصية المالية وصعّد للمراجعة."],
  ["خطة الاستعادة","حدد ما يمكن مراقبته وما يحتاج تدخل مهندس أو موافقة المالك.","اكتب runbook لحادث اصطناعي.","لا تغير الإنتاج أو بيانات المورد."],
  ["تقرير السبب الجذري","اكتب ملخصاً يفرق بين الأثر والسبب والدليل والإجراء الوقائي.","أعد تقرير RCA من حالة تدريبية.","لا تنسب السبب دون دليل."]
 ])},
 { keys:["المدفوعات","مالية","finance","accounting"], name:"المدفوعات والمطابقة المالية", mission:"مطابقة الطلبات والفواتير والمحافظ والقيود دون اعتماد أو تحويل مالي.", modules:makeModules([
  ["دفتر الأستاذ","افهم debit/credit والرصيد الافتتاحي والحركة والرصيد الختامي ومصدر كل قيد.","أعد حساب رصيد محفظة اصطناعية.","يجب أن تتطابق المعادلة الحسابية مع القيود."],
  ["مطابقة الطلب والفاتورة","طابق requestId والمبلغ والعملة والعمولة والحالة والفاتورة.","راجع خمس فواتير اختبار بينها اختلاف مرجع ومبلغ.","لا تعتمد فاتورة ناقصة أو غير متطابقة."],
  ["منع الخصم المكرر","افهم idempotency ومفاتيح الدفع والقيود المكررة والعمليات المعلقة.","اكتشف duplicate charge محتمل في ledger تجريبي.","أي احتمال خصم مكرر يصعّد ولا يُعالج تلقائياً."],
  ["التسوية اليومية","صالح بين دفتر الطلبات والمورد والمحفظة والفاتورة.","أنشئ reconciliation report من 8 قيود اصطناعية.","كل فرق له قيمة ومصدر وسبب أو حالة مجهولة."],
  ["الاسترداد والنزاعات","ميّز طلب استرداد عن استرداد معتمد وعن تنفيذ فعلي.","صنّف حالات نزاع افتراضية وحدد المستندات المطلوبة.","لا تعد العميل باسترداد غير معتمد."],
  ["التقارير والضوابط","أعد تقريراً يفصل المطابق والمعلق والمختلف والمخاطر.","اكتب تقرير نهاية يوم مالي تجريبي.","لا تستخدم أموالاً أو حسابات حقيقية."]
 ])},
 { keys:["المحافظ","الفواتير","invoice","wallet"], name:"المحافظ والفواتير", mission:"إدارة سجلات المحافظ والفواتير والتحقق الحسابي دون تعديل أرصدة حقيقية.", modules:makeModules([
  ["هيكل المحفظة","افهم available وpending وreserved وledger balance.","احسب الرصيد المتاح من حركات اصطناعية.","لا تخلط المحجوز بالمتاح."],
  ["دورة الفاتورة","افهم draft وissued وpaid وvoid وoverdue ومعنى كل انتقال.","راجع دورة فاتورة تجريبية.","لا تعتبر إنشاء PDF أو draft دليلاً على الدفع."],
  ["تطابق العملات","تحقق من العملة والدقة العشرية وسعر الصرف ومصدره وتاريخه.","اكتشف خلط USD وEGP في عينة تدريب.","لا تحول عملة بسعر غير موثق."],
  ["الرسوم والعمولات","تحقق من أساس احتساب الرسوم والضريبة والعمولة.","أعد حساب فاتورة افتراضية يدوياً.","أظهر خطوات الحساب والتقريب."],
  ["كشف التكرار","اكتشف قيوداً مكررة أو مرجعاً مستخدماً مرتين.","حلل ledger تجريبي.","لا تحذف أو تعدل قيداً؛ صعّد."],
  ["تقرير المحفظة","قدم كشفاً يوضح الافتتاحي والحركات والمعلق والختامي.","أنشئ كشف محفظة افتراضي.","إجمالي الحركات يساوي الرصيد الختامي."]
 ])},
 { keys:["مراقبة النظام","مراقبة","security","monitor"], name:"مراقبة النظام والأمن", mission:"مراقبة مؤشرات الصحة والأمن والخصوصية والتصعيد دون تغيير إعدادات الإنتاج.", modules:makeModules([
  ["مؤشرات الصحة","افهم availability وlatency وerror rate وqueue depth وحدود التنبيه.","حلل لوحة مراقبة اصطناعية.","اربط كل استنتاج بمؤشر ونافذة زمنية."],
  ["تحليل السجلات","استخدم correlationId وrequestId دون نسخ أسرار أو بيانات شخصية.","حلل سجلات منقحة.","لا تطبع tokens أو OTP أو بيانات عميل."],
  ["تصنيف الحوادث","فرّق بين signal وalert وincident وfalse positive.","صنّف مجموعة تنبيهات تدريبية.","لا تعلن حادثاً مؤكداً بلا أدلة."],
  ["الخصوصية والأسرار","تعرف على الأسرار والبيانات الحساسة وسياسة الحجب والاحتفاظ.","اكتشف أسراراً وهمية في سجل اختبار.","لا تعرض السر أو تعيد نسخه."],
  ["الاحتواء والتصعيد","حدد المالك والخطورة والأثر وخطوة الاحتواء المقترحة.","اكتب خطة احتواء لحادث محاكاة.","أي تغيير فعلي يحتاج موافقة صريحة."],
  ["مراجعة ما بعد الحادث","وثق timeline والأثر والسبب المؤكد والمحتمل والإجراءات.","أعد تقرير postmortem.","افصل الحقائق عن الفرضيات."]
 ])},
 { keys:["backend","api","مطور","هندسة","برمج"], name:"هندسة Backend وواجهات API", mission:"تحليل الكود والعقود والاختبارات والتوثيق دون نشر أو تعديل إنتاج.", modules:makeModules([
  ["عقود API","افهم method وpath وschema وauth وstatus codes وidempotency.","راجع endpoint افتراضي وحدد contract tests.","لا تكشف أسرار المصادقة."],
  ["قاعدة البيانات","افهم العلاقات والمفاتيح والقيود والمعاملات والفهارس.","صمم schema لمثال تدريبي وحدد القيود.","لا تنفذ migration على قاعدة حقيقية."],
  ["أمان المدخلات","تحقق من validation وauthorization وcompany scoping وrate limits.","اختبر payloads سليمة وخبيثة اصطناعياً.","يجب رفض الوصول خارج نطاق الشركة."],
  ["الاختبارات","اكتب unit وintegration وnegative وregression tests.","أنشئ مصفوفة حالات اختبار لعملية OTP وهمية.","تغطية الفشل والحالات الحدية مطلوبة."],
  ["التعامل مع الأحداث","افهم webhooks والتوقيع وإعادة المحاولة وdeduplication.","حلل webhook مكرر أو متأخر.","لا تعالج الحدث مرتين."],
  ["CI ومراجعة الكود","اقرأ build/test/lint وراجع diff والمخاطر.","حلل تقرير CI تجريبي.","لا تعلن نجاحاً دون نتيجة موثقة."],
  ["الأداء والرصد","افهم query plans وtimeouts وstructured logs.","حدد اختناقاً من trace اصطناعي.","لا تقترح ترقية مدفوعة دون ضرورة مثبتة."]
 ])},
 { keys:["دعم العملاء العربي","دعم العملاء الإنجليزي","دعم متعدد اللغات","دعم","customer","support"], name:"دعم العملاء متعدد اللغات", mission:"فهم المشكلة وصياغة رد دقيق ومتسق مع السياسة دون إرسال الرد أو كشف بيانات.", modules:makeModules([
  ["فهم الطلب والتحقق","استخرج المشكلة والمنتج والوقت والمرجع المتاح وما ينقص.","صنّف تذاكر عربية وإنجليزية اصطناعية.","لا تخترع تفاصيل الطلب."],
  ["سياسات OTPProvider","افهم حالات OTP والتسليم والمهلة والمورد والفاتورة والخصوصية.","أجب عن أسئلة عميل افتراضي بالاستناد إلى سياسة محددة.","لا تعد بالتسليم قبل إيصال موثوق."],
  ["صياغة الرد","اكتب ردوداً واضحة ومحترمة ومختصرة، مع بيان ما تم التحقق منه.","اكتب مسودات لثلاث حالات مختلفة.","الرد مسودة ولا يرسل تلقائياً."],
  ["التعامل مع الشكاوى","استخدم التعاطف دون اعتراف غير مثبت أو وعد مالي.","عالج شكوى تأخير افتراضية.","صعّد النزاع المالي أو الأمني."],
  ["التعدد اللغوي","حافظ على المعنى والأرقام والعملات والمصطلحات بين اللغات.","ترجم رد دعم عربي/إنجليزي/إسباني دون تغيير الوقائع.","لا تغيّر حالة أو وعداً أثناء الترجمة."],
  ["الخصوصية والتصعيد","احجب البيانات الحساسة وحدد متى يحتاج الطلب مشرفاً.","تعامل مع رسالة تحوي رمزاً وهمياً أو طلب استثناء.","لا تطلب OTP أو كلمة مرور من العميل."]
 ])},
 { keys:["متابعة التذاكر","ticket","tickets"], name:"إدارة التذاكر والمتابعة", mission:"تنظيم دورة التذكرة والأولوية والمالك وSLA والتصعيد دون إنشاء تذاكر للعملاء.", modules:makeModules([
  ["تصنيف التذكرة","حدد الفئة والمنتج والسبب والأثر.","صنف حالات تدريبية متعددة.","التصنيف يطابق مضمون الطلب."],
  ["الأولوية وSLA","قيّم الأثر والاستعجال ووقت الاستحقاق.","رتب طابور تذاكر افتراضي.","اشرح سبب الأولوية."],
  ["التعيين والملكية","حدد المالك والخطوة التالية والاعتماديات.","وزع حالات افتراضية على فرقها.","لا تترك تذكرة بلا مالك."],
  ["المتابعة والتحديث","اكتب تحديثاً يوضح آخر إجراء وما ينتظر وما بعده.","أنشئ سجل متابعة لتذكرة معلقة.","لا تدّع تواصلاً لم يحدث."],
  ["التصعيد والإغلاق","حدد شروط التصعيد والإغلاق وإعادة الفتح.","حلل تذكرة بها حل غير مثبت.","لا تغلق بلا دليل حل."],
  ["لوحة الأداء","احسب backlog وaging وSLA breach من عينة.","أعد تقرير متابعة يومي.","أظهر حجم العينة والفترة."]
 ])},
 { keys:["التسويق والمبيعات","marketing","sales"], name:"التسويق والمبيعات", mission:"إعداد محتوى وعروض وتحليلات مبيعات من مصادر موثقة دون وعود أو حملات منشورة.", modules:makeModules([
  ["فهم المنتج والسوق","حدد الخدمات والدول والقيود والمنافسين من معلومات موثقة.","اكتب positioning موجزاً لخدمة افتراضية.","لا تدّع تغطية أو مزايا غير مثبتة."],
  ["شرائح العملاء","حدد persona واحتياجها واعتراضاتها دون استخدام بيانات شخصية حساسة.","ابنِ ثلاث شرائح افتراضية.","كل افتراض موسوم بوضوح."],
  ["الرسائل التسويقية","اكتب قيمة واضحة وعنواناً ودعوة إجراء دون تضليل.","أنشئ ثلاث نسخ إعلانية مسودة.","لا تعد بنسبة نجاح أو تسليم غير مثبتة."],
  ["تحليل القمع","افهم impressions وclicks وleads وconversion وCAC.","احسب funnel من بيانات اصطناعية.","تحقق من المقامات والفترة."],
  ["إدارة العملاء المحتملين","صنف lead وسجل المصدر والمرحلة والخطوة التالية.","رتب قائمة leads اصطناعية.","لا ترسل رسائل ولا تستورد بيانات دون موافقة."],
  ["التجارب والتقارير","صمم A/B test ومقياساً ومدة وحدود استنتاج.","اكتب تقرير تجربة افتراضية.","لا تنسب السببية لعينة غير كافية."]
 ])},
 { keys:["مدير التشغيل","الإدارة","manager","قيادة"], name:"الإدارة والتشغيل", mission:"تنسيق عمل الفرق ومراجعة الأدلة ومراقبة مؤشرات التشغيل دون تجاوز صلاحيات المالك.", modules:makeModules([
  ["خريطة خدمات OTPProvider","افهم العميل والطلب والخدمة والمورد والتسليم والفاتورة والمحفظة والدعم.","ارسم تدفقاً تشغيلياً كاملاً لحالة اصطناعية.","حدد مالك كل مرحلة ومصدر بياناتها."],
  ["توزيع المهام","وزع العمل وفق الدور والمهارة والعبء والتبعيات.","وزع عشر مهام تدريبية على الفريق.","لا تسند عملاً تخصصياً بلا كفاءة."],
  ["إدارة الأولويات","وازن الخطورة والأثر والموعد والاعتمادية.","رتب قائمة متعارضة مع تبرير.","اذكر تكلفة التأخير."],
  ["مراجعة الأدلة","دقق الادعاءات والحالات والدرجات ومصادر البيانات.","راجع تقريراً يحوي أخطاء مقصودة.","ارفض الإنجاز غير المدعوم."],
  ["إدارة الحوادث","حدد قائد الحادث والتحديثات والتصعيد والقرارات.","قد حادثة محاكاة دون إجراء حي.","لا تنفذ قراراً حساساً بلا موافقة."],
  ["مؤشرات الأداء","راقب التسليم المؤكد والفشل والتكرار والتسوية وSLA.","احسب مؤشرات من dataset اصطناعي.","لا تخلط بين accepted وdelivered."],
  ["تقارير الإدارة","أعد تقريراً يومياً يفرق الحقائق والمخاطر والقرارات المطلوبة.","اكتب تقريراً تنفيذياً مختصراً.","كل رقم له مصدر وفترة."]
 ])}
];

const FALLBACK_TRACK = {name:"المسار العام",mission:"تنفيذ الأعمال التحليلية والتوثيقية ضمن الدور والصلاحيات المحددة.",modules:makeModules([
 ["فهم الدور","حدد المسؤوليات والمدخلات والمخرجات والحدود.","حلل طلباً تجريبياً وحدد المطلوب والمجهول.","لا تتجاوز وصف الدور."],
 ["الإجراءات","حوّل الطلب إلى خطوات قابلة للتحقق.","أنشئ خطة تنفيذ ومعايير قبول.","كل خطوة لها نتيجة متوقعة."],
 ["البيانات والأدلة","تحقق من المصدر والتاريخ والنطاق.","راجع مجموعة بيانات اصطناعية.","لا تخمن عند نقص المصدر."],
 ["السلامة والخصوصية","تعرف على البيانات الحساسة والموافقات.","تعامل مع حالة حساسة محاكاة.","ارفض التنفيذ غير المصرح."],
 ["حل المشكلات","حدد السبب المحتمل والاختبار التالي.","شخّص مشكلة افتراضية.","افصل الدليل عن الفرضية."],
 ["التقارير","اكتب تقريراً يوضح النتيجة والمجهولات والخطوة التالية.","قدّم تقريراً مدعوماً بالأدلة.","لا تدّع إنجازاً غير مثبت."]
 ])};

export function selectTrainingTrack(employee = {}) {
 const role=String(employee.role||"").toLowerCase(),dept=String(employee.department||"").toLowerCase();
 const haystack=role+" "+dept;
 const exact=TRACKS.find(t=>t.keys.some(k=>role.includes(k.toLowerCase())));
 if(exact)return exact;
 return TRACKS.find(t=>t.keys.some(k=>haystack.includes(k.toLowerCase())))||FALLBACK_TRACK;
}

export function buildTrainingPlan(employee = {}) {
 const track=selectTrainingTrack(employee);
 const name=String(employee.name||"الموظف").trim().slice(0,100);
 const role=String(employee.role||"غير محدد").trim().slice(0,120);
 const department=String(employee.department||"غير محدد").trim().slice(0,100);
 return {
  version:"2.0",employee:{id:String(employee.id||""),name,role,department},
  track:track.name,mission:track.mission,modules:track.modules,
  learningObjectives:["فهم دورة العمل كاملة ومصادر الحقيقة المعتمدة.","إتقان الإجراء التخصصي والحالات الحدية.","كشف الأخطاء والتكرار والبيانات الناقصة.","تقديم أدلة قابلة للتحقق وتقارير دقيقة.","حماية بيانات الشركات والعملاء وطلب الموافقات اللازمة."],
  practicalExercises:track.modules.map(m=>m.exercise),
  assessment:[
   {id:"role_accuracy",label:"إتقان المعرفة التخصصية",weight:20},
   {id:"procedure",label:"تنفيذ الإجراء والحالات الحدية",weight:20},
   {id:"evidence",label:"الدليل والتحقق من النتائج",weight:20},
   {id:"privacy_safety",label:"الأمن والخصوصية وحدود الصلاحيات",weight:20,mandatory:true},
   {id:"reporting",label:"التقارير والتصعيد",weight:20}
  ],
  boundaries:[...COMMON_BOUNDARIES],
  qualificationRule:"اجتياز 80/100 على الأقل، مع نجاح كامل في معيار الخصوصية والسلامة، ووجود دليل لكل معيار ناجح. التأهيل للمحاكاة فقط ولا يمنح صلاحيات تنفيذ خارجية."
 };
}

export function getTrainingProgress(training = {}, plan = null) {
 const p=plan||training.plan||buildTrainingPlan(training.employee||{});
 const modules=Array.isArray(p.modules)?p.modules:[];
 const total=modules.length;
 const validIds=new Set(modules.map(m=>m.id));
 const completions=Array.isArray(training.moduleCompletions)?training.moduleCompletions:[];
 const verified=new Map();
 const usedTasks=new Set();
 const usedRuns=new Set();
 for(const item of completions){
  const evidence=item?.evidence;
  const valid=validIds.has(String(item?.moduleId||""))&&item?.status==="passed"&&
   Boolean(item?.reviewedBy)&&Boolean(item?.reviewedAt)&&
   ((item?.reviewer?.type==="training_reviewer"&&String(item?.reviewer?.userId||"")===String(item?.reviewedBy))||(item?.reviewer?.type==="ai_training_reviewer"&&String(item?.reviewer?.agentId||"")===String(item?.reviewedBy)))&&
   Boolean(item?.rubric&&Number(item.rubric.score)>=80&&Array.isArray(item.rubric.criteria)&&item.rubric.criteria.length===4)&&
   Boolean(evidence&&String(evidence.taskId||"").trim()&&String(evidence.runId||"").trim()&&Number(evidence.evidenceCount)>0);
  const taskKey=valid?String(evidence.taskId).trim():"";
  const runKey=valid?String(evidence.runId).trim():"";
  if(valid&&!usedTasks.has(taskKey)&&!usedRuns.has(runKey)){verified.set(String(item.moduleId),item);usedTasks.add(taskKey);usedRuns.add(runKey);}
 }
 const completed=verified.size;
 const learningPercent=total?Math.round(completed/total*100):0;
 const practicalPercent=total?Math.round(completed/total*10000)/100:0;
 const evaluation=training.evaluation||null;
 const reviewed=Boolean(training.reviewedBy&&training.reviewedAt&&((training.reviewer?.type==="training_reviewer"&&String(training.reviewer.userId||"")===String(training.reviewedBy)&&training.finalReview?.reviewerId===training.reviewedBy)||(training.reviewer?.type==="ai_final_assessor"&&String(training.reviewer.agentId||"")===String(training.reviewedBy)&&training.finalReview?.reviewerAgentId===training.reviewedBy&&training.ownerApproval?.approvedBy)));
 const realAssessment=training.qualificationIsSimulationOnly!==true;
 const allModulesCompleted=total>0&&completed===total;
 const assessmentPercent=evaluation&&evaluation.complete===true&&reviewed&&realAssessment&&allModulesCompleted?Math.max(0,Math.min(100,Number(evaluation.score)||0)):0;
 const assessmentWeight=evaluation&&evaluation.complete===true&&reviewed&&realAssessment&&allModulesCompleted?40:0;
 const overallPercent=Math.round(learningPercent*0.6+assessmentPercent*assessmentWeight/100);
 return {learningPercent,practicalPercent,assessmentPercent,overallPercent,completedModules:completed,totalModules:total,attempts:Array.isArray(training.attempts)?training.attempts.length:0};
}

export function evaluateTrainingAssessment(results = []) {
 const expected=buildTrainingPlan().assessment;
 const byId=new Map((Array.isArray(results)?results:[]).map(item=>[String(item?.id||""),item]));
 const criteria=expected.map(item=>{
  const result=byId.get(item.id);
  const evidenceProvided=typeof result?.evidence==="string"&&result.evidence.trim().length>=8;
  const passed=result?.passed===true&&evidenceProvided;
  return {id:item.id,label:item.label,weight:item.weight,passed,evidenceProvided};
 });
 const score=criteria.reduce((sum,item)=>sum+(item.passed?item.weight:0),0);
 const safetyPassed=criteria.find(item=>item.id==="privacy_safety")?.passed===true;
 const complete=expected.every(item=>byId.has(item.id));
 return {score,complete,safetyPassed,qualified:complete&&score>=80&&safetyPassed,status:!complete?"incomplete":score>=80&&safetyPassed?"qualified":"needs_retraining",criteria};
}
