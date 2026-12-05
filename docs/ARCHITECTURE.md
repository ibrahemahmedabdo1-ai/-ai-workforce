# المعمارية المستهدفة

## حدود النسخة الحالية
الواجهة الحالية نموذج محلي لإدارة السجلات. لا يوجد API أو قاعدة بيانات أو Agent Runtime أو تنفيذ أدوات. يجب عدم وضع أسرار أو بيانات عملاء إنتاجية فيها.

## الخدمات المطلوبة قبل التشغيل الحقيقي
1. API Gateway + مصادقة وجلسات.
2. PostgreSQL مع tenant_id وعزل بيانات الشركات.
3. Queue + Durable Workers لتشغيل المهام بعد إغلاق الهاتف.
4. Agent Runtime مع Model Router وتحديد ميزانية/حدود لكل تشغيل.
5. Knowledge ingestion لتخزين الملفات وفهرستها واسترجاعها.
6. Tool Gateway بموصلات محددة وصلاحيات deny-by-default.
7. Approval Service للإجراءات الحساسة.
8. Audit log غير قابل للتعديل من الموظف.
9. Observability وتكلفة وجودة وقياس أداء.

## نموذج البيانات الأساسي
- companies
- users, memberships, roles, permissions
- employees (identity/persona)
- job_profiles (responsibilities, SOPs, KPIs)
- projects (scope, resources, integrations)
- knowledge_files, knowledge_chunks
- conversations, memories
- tasks, task_runs, run_events
- tool_connections, tool_grants
- approval_requests
- audit_events, budgets, shifts, handoffs

## الفصل المفاهيمي
- الموظف: الشخصية والذاكرة والقدرات.
- الوظيفة: المسؤوليات والإجراءات ومؤشرات النجاح.
- المشروع: الملفات والأنظمة والعملاء والبيانات.

## ضوابط لا بد منها
- عزل صارم بين الشركات والموظفين.
- أقل صلاحية ممكنة، ورفض افتراضي لأي أداة غير ممنوحة.
- موافقة المالك قبل تغيير الأرصدة أو الدفع/الاسترداد أو الأسعار أو النشر أو الأسرار أو العمليات المدمرة أو الصلاحيات أو الحملات الجماعية.
- لا يعتمد الموظف عمله بنفسه.
- idempotency لكل إجراء مالي أو callback.
- لا خصم لعميل OTPProvider ولا إيراد للمورد بمجرد قبول الطلب؛ يلزم إثبات تسليم موثوق. تكرار إشعارات التسليم لا يكرر الخصم.
- لا اتصال بموارد OTPProvider الإنتاجية قبل إعداد موصل مستقل ومنح صلاحية صريحة واختبار آمن.

## مراحل التنفيذ
- المرحلة 1: واجهة تأسيسية وAndroid build pipeline.
- المرحلة 2: Backend ومصادقة وقاعدة بيانات وعزل الشركات.
- المرحلة 3: Agent Runtime وQueue وModel Router.
- المرحلة 4: المعرفة والأدوات والموافقات والتدقيق.
- المرحلة 5: اختبارات OTPProvider التجريبية ثم تفعيل محدود بموافقة المالك.
