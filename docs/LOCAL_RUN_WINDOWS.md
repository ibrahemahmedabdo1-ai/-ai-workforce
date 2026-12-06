# تشغيل AI Workforce محلياً على Windows

هذا المسار يشغّل نسخة فرع الإصلاح محلياً دون إنشاء Deployment أو تغيير Production.

## المتطلبات
- Windows PowerShell أو CMD.
- Node.js 22 أو أحدث.
- Git.
- Vercel CLI، ويُثبّت ملف التشغيل تلقائياً إذا لم يكن موجوداً.
- صلاحية الدخول إلى فريق Vercel `otpprovider`.

## التشغيل
افتح PowerShell ونفّذ:

```powershell
cd $HOME
git clone --branch release/hardening-and-completion https://github.com/ibrahemahmedabdo1-ai/-ai-workforce.git ai-workforce-local
cd ai-workforce-local
.`RUN_LOCAL_WINDOWS.bat
```

إذا كان المجلد موجوداً بالفعل، لا تعِد clone؛ ادخل إليه وشغّل الملف.

ملف التشغيل:
1. يربط المجلد بمشروع Vercel الموجود `ai-workforce-free` داخل فريق `otpprovider`.
2. يسحب متغيرات بيئة **Development فقط** إلى `.env.local`.
3. يثبت الاعتماديات.
4. يشغّل `vercel dev` على `http://localhost:3000`.

لا يشغّل `vercel deploy` ولا ينشئ Production deployment. لا ترفع `.env.local` إلى GitHub أو تشارك محتواه.

## إعداد قاعدة بيانات الشركة
- بعد التأكد من أن `WORKFORCE_DATABASE_URL` يشير إلى مشروع Neon المخصص `ai-workforce-core`، طبّق بالترتيب `0003_employee_operations.sql` ثم `0004_employee_chat_meetings.sql` على قاعدة `neondb` في ذلك المشروع فقط.
- لا تطبق هذا الملف على قاعدة OTPProvider أو قاعدة Sara. لا يحتويان على بيانات جاهزة؛ ينشأ فريق الـ16 موظفًا عند إنشاء أول شركة من لوحة المنصة. محادثات الموظفين واجتماعات الفريق تحفظ في جداول migration 0004.

## أول دخول
- افتح `http://localhost:3000`.
- أنشئ حساب Owner الأول بالبريد وكلمة مرور من 12 إلى 128 حرفاً باستخدام رمز التأسيس الموجود في بيئة Development.
- بعد الإنشاء، سجّل الدخول بالبريد وكلمة المرور.
- المالك ينشئ حسابات الفريق من لوحة حسابات الفريق.
- استخدم `http://localhost:3000/sara.html` لسارة.

## حدود التشغيل
- قواعد البيانات المستخدمة هي قواعد AI Workforce وSara المنفصلة، وليست قاعدة OTPProvider الإنتاجية.
- مفتاح Gemini غير مضبوط حالياً في بيئة Development؛ لذلك تسجيل الدخول والبيانات والمهام المسجلة متاحة للاختبار، لكن ردود النموذج الذكي في المحادثة وتشغيل المهام عبر Gemini ستظهر كغير مهيأة حتى إضافة مفتاح صالح كـ Secret.
- هذه نسخة تطوير محلية؛ لا تترك خادم التطوير مفتوحاً على شبكة عامة.
- لإيقاف الخادم اضغط Ctrl+C في نافذة التشغيل.
