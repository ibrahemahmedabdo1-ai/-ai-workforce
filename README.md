# AI Workforce

منصة لإدارة فريق من موظفي الذكاء الاصطناعي مع مساعد شخصي مستقل باسم Sara.

## المكونات الحالية

- `web/`: واجهة ويب عربية RTL وPWA، تشمل لوحة الشركة وصفحة Sara.
- `api/sara.js`: API لسارة، متصل بقاعدة Sara المستقلة.
- `api/workforce.js`: API لمساحة الشركة والموظفين والمهام والتشغيل والموافقات وسجل التدقيق.
- `api/health.js`: فحص وجود الإعدادات المطلوبة فقط؛ لا يثبت اتصال قواعد البيانات أو نجاح Gemini.
- `android/`: غلاف Android يعرض أصول الويب.
- `docs/`: المعمارية، الإعداد المجاني، وحواجز ما قبل الإصدار.

## حدود التشغيل الحالية — مهمة

هذه نسخة تطوير وليست إصدارًا إنتاجيًا مكتملًا.

- تمت إضافة دخول بالبريد وكلمة المرور، وتجزئة كلمات المرور بـ scrypt، وجلسات HttpOnly، وأدوار Owner/Admin/Operator/Support/Viewer.
- يسمح بحساب Owner واحد فقط؛ المالك وحده ينشئ حسابات الفريق. يلزم تطبيق migration `db/migrations/0001_authentication.sql` وضبط `WORKFORCE_OWNER_SETUP_TOKEN` قبل أول دخول.
- تشغيل مهام الموظفين حاليًا متزامن داخل طلب API، وليس Queue/Worker دائمًا.
- نتائج الموظفين تحليل ومسودات فقط؛ لا تنفذ معاملات مالية أو رسائل OTP أو إجراءات خارجية.
- قرارات الموافقة تسجل القرار فقط ولا تنفذ الإجراء الموافق عليه.
- لا تعتبر مؤشرات إعدادات الصحة اختبارًا لاتصال Neon أو استجابة Gemini.
- قاعدة Sara الشخصية منفصلة عن قاعدة Workforce.
- يمنع توصيل قاعدة OTPProvider الإنتاجية أو استخدام بيانات عملاء حقيقية في الاختبارات.

## التشغيل المحلي الفوري على Windows

شغّل `RUN_LOCAL_WINDOWS.bat` وفق الخطوات في `docs/LOCAL_RUN_WINDOWS.md`. هذا يستخدم Vercel Development env فقط ويشغّل `vercel dev` محلياً؛ لا ينشر Production.

## التطوير والاختبار

يتطلب Node.js 22. لتشغيل اختبارات API:

```bash
npm install --ignore-scripts --no-audit --no-fund
node --test tests/api-security.test.js
```

GitHub Actions يفحص صياغة ملفات API والواجهة ويشغّل اختبارات الحماية. كما يبني Android Debug APK كـ Artifact للاختبار، وليس APK Release موقعًا.

## روابط

- واجهة المنصة: https://ai-workforce-free.vercel.app
- Sara: https://ai-workforce-free.vercel.app/sara.html
- مستودع GitHub: https://github.com/ibrahemahmedabdo1-ai/-ai-workforce
- بوابة الإصدار: `docs/RELEASE_HARDENING.md`
