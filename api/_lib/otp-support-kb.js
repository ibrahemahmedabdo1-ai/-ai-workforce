// OTPProvider customer-support knowledge base for AI Workforce employees.
// Every FACT cites the OTPProvider repository file it was taken from (repo ibrahemahmedabdo1-ai/otpprovidersas).
// Replies are DRAFTS ONLY: they never state a result (delivered / credited / refunded / fixed) that the caller did not
// pass in as verified evidence, and they never contain invented ids, balances or times.

export const LANGS = ["ar", "en", "ru", "es", "de", "zh"];

export const FACTS = [
  { id: "live_off", text: "Live OTP sending is not enabled yet; only sandbox (test API key) requests work. A live key returns live_mode_not_enabled.", source: "backend/api/src/otp/otp.service.ts; docs/operations/RUNBOOK.md" },
  { id: "topup_manual", text: "A top-up request does not move money. An admin credits the wallet only after verifying the receipt in the receiving account.", source: "docs/operations/RUNBOOK.md; docs/api/openapi.yaml (/v1/console/wallet/deposits)" },
  { id: "support_no_balance", text: "Support staff can never approve deposits or change balances; balance corrections are new append-only ledger entries.", source: "docs/operations/RUNBOOK.md; docs/operations/INCIDENT-RESPONSE.md" },
  { id: "charge_on_delivery", text: "Charges apply only to confirmed deliveries.", source: "docs/legal/TEMPLATES.md; packages/database/migrations/0012_zero_cost_delivery_billing.sql" },
  { id: "refund_undefined", text: "The refund and expiry policy is not defined in the repository; no refund may be promised. Disputed charges require the request ID and are decided by staff.", source: "docs/legal/TEMPLATES.md (Top-up and Refund Policy)" },
  { id: "otp_status", text: "An OTP request status is one of pending, sent, verified, expired, cancelled, failed, locked. Delivery rows move through queued, sent, accepted, delivered or failed.", source: "packages/database/migrations/0001_init.sql; backend/api/src/otp/otp.service.ts" },
  { id: "whatsapp_best_effort", text: "WhatsApp delivery uses a linked device, is best-effort, may be delayed, limited or blocked, and is never guaranteed; email is the recommended fallback.", source: "docs/operations/RUNBOOK.md; docs/legal/TEMPLATES.md" },
  { id: "cancel_pending", text: "A request cannot be cancelled while the provider has not confirmed delivery or failure (delivery_pending).", source: "backend/api/src/otp/otp.service.ts" },
  { id: "verify_limits", text: "A code is 4-8 digits, has a maximum number of attempts, and expires; too many wrong attempts lock the request.", source: "backend/api/src/otp/otp.service.ts" },
  { id: "tickets_public_only", text: "Customers see only public ticket messages; internal notes are never shown to customers.", source: "docs/operations/RUNBOOK.md; docs/api/openapi.yaml (/v1/console/tickets/{id})" },
  { id: "invoices_staff", text: "Invoices are created as drafts by Admin or Super Admin and emailed to the customer's registered address; creating an invoice does not change wallet balances.", source: "docs/api/openapi.yaml (/v1/admin/invoices)" },
  { id: "privacy", text: "OTP codes are stored hashed and recipients are stored encrypted; account, wallet, ticket and delivery-status data are processed. Retention periods are not defined in the repository.", source: "docs/legal/TEMPLATES.md; packages/database/migrations/0001_init.sql" },
  { id: "auth_recovery", text: "Password reset and email verification exist via the auth endpoints; email delivery depends on the configured email provider.", source: "docs/api/openapi.yaml (/v1/auth/password/reset, /v1/auth/verify-email); docs/operations/RUNBOOK.md" }
];

// Each scenario: classification keywords per language, data needed, what the employee may do, escalation and "final answer forbidden" rules, and drafts.
export const SCENARIOS = {
  otp_not_arrived: { keys: ["otp", "code didn't", "not arrive", "didn't arrive", "no code", "لم يصل", "ما وصل", "الكود لم", "не пришел", "не приш", "no llegó", "no recibí", "nicht angekommen", "nicht erhalten", "没收到", "未收到"],
    facts: ["live_off", "otp_status", "whatsapp_best_effort"], needs: ["requestId", "channel", "approximate time", "project"], allowed: "قراءة حالة الطلب والتوصيل (قراءة فقط) وصياغة رد؛ لا إعادة إرسال", escalate: "فشل مؤكد من المزود أو تأخر متكرر أو بلا requestId بعد طلبه مرتين", forbiddenUntil: "إثبات حالة التوصيل من النظام",
    reply: {
      en: "Thank you for contacting us. To check your request we need the request ID, the channel (email or WhatsApp) and the approximate time you sent it. We will review its status and get back to you. Please note WhatsApp delivery is best-effort and email is the more reliable fallback.",
      ar: "شكرًا لتواصلك معنا. لفحص طلبك نحتاج إلى رقم الطلب (request ID) والقناة المستخدمة (بريد إلكتروني أو واتساب) والوقت التقريبي للإرسال. سنراجع حالة الطلب ونوافيك بالنتيجة. نلفت انتباهك إلى أن التوصيل عبر واتساب بأفضل جهد وغير مضمون، والبريد الإلكتروني بديل أكثر اعتمادية.",
      ru: "Спасибо за обращение. Чтобы проверить ваш запрос, нам нужны ID запроса, канал (email или WhatsApp) и примерное время отправки. Мы проверим статус и вернёмся к вам. Доставка через WhatsApp не гарантируется, надёжнее использовать email.",
      es: "Gracias por contactarnos. Para revisar su solicitud necesitamos el ID de la solicitud, el canal (correo o WhatsApp) y la hora aproximada del envío. Revisaremos su estado y le responderemos. La entrega por WhatsApp es de mejor esfuerzo; el correo es una alternativa más fiable.",
      de: "Vielen Dank für Ihre Nachricht. Zur Prüfung benötigen wir die Anfrage-ID, den Kanal (E-Mail oder WhatsApp) und die ungefähre Sendezeit. Wir prüfen den Status und melden uns. Die Zustellung per WhatsApp erfolgt nach bestem Bemühen; E-Mail ist verlässlicher.",
      zh: "感谢您联系我们。为核查您的请求，请提供请求ID、使用的渠道（邮件或WhatsApp）以及大致发送时间。我们会检查状态并回复您。请注意WhatsApp投递为尽力而为，邮件更可靠。" } },
  paid_no_balance: { keys: ["paid", "top-up", "topup", "deposit", "balance not", "دفعت", "شحنت", "الرصيد لم", "لم يضف", "оплатил", "пополн", "баланс", "pagué", "saldo", "recarga", "bezahlt", "aufgeladen", "guthaben", "已付款", "充值", "余额"],
    facts: ["topup_manual", "support_no_balance"], needs: ["deposit request id", "amount", "payment receipt/reference", "payment date"], allowed: "قراءة حالة طلب الإيداع فقط", escalate: "دائمًا للمراجعة المالية البشرية؛ الدعم لا يعتمد الإيداعات", forbiddenUntil: "اعتماد إداري موثّق للإيداع",
    reply: {
      en: "Thank you. Top-ups are credited manually: a request does not move money, and an administrator credits your wallet only after verifying the payment in our receiving account. Please send the top-up request ID, the amount, the payment reference/receipt and the payment date. We have passed this to the finance review and will update you once it has been verified.",
      ar: "شكرًا لك. الشحن يتم يدويًا: طلب الشحن لا ينقل أموالًا، ويضيف المسؤول الرصيد بعد التحقق من وصول المبلغ إلى حسابنا. أرسل لنا رقم طلب الشحن والمبلغ ومرجع/إيصال الدفع وتاريخه. أحلنا الطلب إلى المراجعة المالية وسنوافيك بعد التحقق.",
      ru: "Спасибо. Пополнения зачисляются вручную: заявка не перемещает деньги, администратор зачисляет средства после проверки поступления платежа. Пришлите ID заявки, сумму, номер/чек платежа и дату. Мы передали обращение на финансовую проверку и сообщим результат.",
      es: "Gracias. Las recargas se acreditan manualmente: la solicitud no mueve dinero y un administrador acredita el saldo tras verificar el pago en nuestra cuenta. Envíe el ID de la solicitud, el importe, la referencia o comprobante y la fecha. Lo hemos pasado a revisión financiera y le informaremos.",
      de: "Danke. Aufladungen werden manuell gutgeschrieben: Eine Anfrage bewegt kein Geld; ein Administrator schreibt erst nach Prüfung des Zahlungseingangs gut. Bitte senden Sie Anfrage-ID, Betrag, Zahlungsreferenz/Beleg und Datum. Wir haben es an die Finanzprüfung weitergegeben und melden uns nach der Prüfung.",
      zh: "谢谢。充值为人工入账：提交充值请求不会转移资金，管理员核实款项到账后才会为您的钱包入账。请提供充值请求ID、金额、付款凭证/参考号和付款日期。我们已转交财务核查，核实后会通知您。" } },
  failed_request: { keys: ["failed", "error", "فشل", "خطأ", "ошибк", "не удалось", "falló", "fehlgeschlagen", "失败", "错误"],
    facts: ["otp_status", "verify_limits", "live_off"], needs: ["requestId", "error code/message", "time", "project", "test or live key"], allowed: "قراءة حالة الطلب وسجل التوصيل", escalate: "فشل مزود أو تكرار نفس الخطأ", forbiddenUntil: "معرفة سبب الفشل من السجل",
    reply: {
      en: "Sorry for the trouble. Please share the request ID, the exact error code or message, the time, and whether you used a test or live API key (live sending is not enabled yet, so live keys return live_mode_not_enabled). We will check the request and its delivery record and report back.",
      ar: "نعتذر عن الإزعاج. أرسل لنا رقم الطلب ورمز/نص الخطأ بالضبط ووقت حدوثه ونوع المفتاح المستخدم (اختبار أم فعلي؛ الإرسال الفعلي غير مفعّل بعد، لذلك يعيد المفتاح الفعلي live_mode_not_enabled). سنفحص الطلب وسجل التوصيل ونوافيك بالنتيجة.",
      ru: "Приносим извинения. Пришлите ID запроса, точный код или текст ошибки, время и тип ключа (тестовый или боевой; боевая отправка пока не включена, поэтому боевой ключ возвращает live_mode_not_enabled). Мы проверим запрос и журнал доставки и ответим.",
      es: "Disculpe las molestias. Envíe el ID de la solicitud, el código o mensaje de error exacto, la hora y si usó una clave de prueba o real (el envío real aún no está habilitado, por eso devuelve live_mode_not_enabled). Revisaremos la solicitud y su registro de entrega.",
      de: "Entschuldigung für die Unannehmlichkeiten. Bitte senden Sie Anfrage-ID, genauen Fehlercode/-text, Zeitpunkt und ob ein Test- oder Live-Schlüssel genutzt wurde (Live-Versand ist noch nicht aktiviert und liefert live_mode_not_enabled). Wir prüfen Anfrage und Zustellprotokoll und melden uns.",
      zh: "给您带来不便，非常抱歉。请提供请求ID、确切的错误代码或信息、发生时间，以及使用的是测试还是正式密钥（正式发送尚未开放，正式密钥会返回 live_mode_not_enabled）。我们会检查请求及投递记录并回复您。" } },
  charge_complaint: { keys: ["charged", "charge", "overcharged", "خصم", "تم خصم", "محاسب", "списал", "списание", "cobro", "cobraron", "abgebucht", "berechnet", "扣费", "多扣"],
    facts: ["charge_on_delivery", "refund_undefined", "support_no_balance"], needs: ["requestId(s)", "date range", "amount disputed"], allowed: "قراءة سجل الحركات والتوصيل", escalate: "دائمًا عند ثبوت خصم بلا توصيل مؤكد", forbiddenUntil: "مطابقة السجل المالي مع حالة التوصيل",
    reply: {
      en: "Thank you for flagging this. Charges apply only to confirmed deliveries. Please send the request ID(s), the date range and the amount you dispute. We will compare the wallet ledger with the delivery records and let you know the result; any correction is made by staff through a ledger entry.",
      ar: "شكرًا على التنبيه. الخصم يتم فقط على التوصيلات المؤكدة. أرسل لنا أرقام الطلبات والفترة الزمنية والمبلغ المعترض عليه. سنطابق سجل المحفظة مع سجلات التوصيل ونبلغك بالنتيجة، وأي تصحيح يتم عبر قيد في السجل المالي من الفريق المختص.",
      ru: "Спасибо, что сообщили. Списания производятся только за подтверждённые доставки. Пришлите ID запросов, период и спорную сумму. Мы сверим журнал кошелька с записями доставки и сообщим результат; любые корректировки выполняет персонал записью в журнале.",
      es: "Gracias por avisarnos. Solo se cobran las entregas confirmadas. Envíe los ID de solicitud, el periodo y el importe en disputa. Compararemos el libro del monedero con los registros de entrega y le informaremos; cualquier corrección la hace el personal mediante un asiento.",
      de: "Danke für den Hinweis. Abgerechnet werden nur bestätigte Zustellungen. Bitte senden Sie Anfrage-ID(s), Zeitraum und den strittigen Betrag. Wir gleichen das Wallet-Journal mit den Zustelldaten ab und melden uns; Korrekturen erfolgen durch das Team per Buchung.",
      zh: "感谢提醒。仅对已确认的投递计费。请提供请求ID、日期范围和有争议的金额。我们会将钱包流水与投递记录比对并告知结果；任何更正均由工作人员通过账本分录完成。" } },
  refund_request: { keys: ["refund", "money back", "استرداد", "استرجاع", "رد المبلغ", "возврат", "вернуть деньги", "reembolso", "devolución", "erstattung", "rückerstattung", "退款", "退钱"],
    facts: ["refund_undefined", "topup_manual", "support_no_balance"], needs: ["requestId or deposit id", "reason", "amount"], allowed: "تسجيل الطلب فقط", escalate: "دائمًا للإدارة؛ لا وعد بالاسترداد", forbiddenUntil: "قرار إداري موثّق (والسياسة غير معرّفة حاليًا)",
    reply: {
      en: "We have recorded your refund request. We cannot confirm a refund at this stage: it must be reviewed and decided by our team after verifying the payment and usage. Please send the deposit or request ID, the amount and the reason. We will update you with the decision.",
      ar: "سجّلنا طلب الاسترداد. لا يمكننا تأكيد الاسترداد في هذه المرحلة؛ فالقرار يصدر من فريقنا بعد التحقق من الدفع والاستخدام. أرسل رقم الإيداع أو الطلب والمبلغ والسبب، وسنوافيك بالقرار.",
      ru: "Мы зарегистрировали запрос на возврат. На данном этапе подтвердить возврат нельзя: решение принимает наша команда после проверки платежа и использования. Пришлите ID платежа или запроса, сумму и причину. Мы сообщим решение.",
      es: "Hemos registrado su solicitud de reembolso. Por ahora no podemos confirmarlo: lo revisa y decide nuestro equipo tras verificar el pago y el uso. Envíe el ID del depósito o solicitud, el importe y el motivo. Le comunicaremos la decisión.",
      de: "Wir haben Ihre Erstattungsanfrage erfasst. Eine Erstattung können wir derzeit nicht zusagen: Sie wird nach Prüfung von Zahlung und Nutzung vom Team entschieden. Bitte senden Sie Einzahlungs-/Anfrage-ID, Betrag und Grund. Wir informieren Sie über die Entscheidung.",
      zh: "我们已记录您的退款申请。目前无法确认退款：需由团队核实付款和使用情况后决定。请提供充值/请求ID、金额和原因，我们会通知您决定结果。" } },
  cannot_login: { keys: ["login", "log in", "password", "sign in", "تسجيل الدخول", "كلمة المرور", "لا أستطيع الدخول", "войти", "пароль", "вход", "iniciar sesión", "contraseña", "anmelden", "passwort", "登录", "密码"],
    facts: ["auth_recovery"], needs: ["account email", "error shown"], allowed: "إرشاد لإعادة تعيين كلمة المرور؛ لا تغيير كلمات مرور", escalate: "اشتباه اختراق أو قفل حساب", forbiddenUntil: "—",
    reply: {
      en: "Sorry you cannot sign in. Please use the password reset option on the sign-in page, and check that the verification/reset email is not in spam. If it still fails, tell us the account email and the exact message shown. For your security we will never ask for your password or codes.",
      ar: "نأسف لتعذر الدخول. جرّب خيار إعادة تعيين كلمة المرور من صفحة الدخول وتأكد من مجلد الرسائل غير المرغوبة. إن استمرت المشكلة أرسل لنا بريد الحساب ونص الرسالة الظاهرة. حرصًا على أمانك لن نطلب منك كلمة المرور أو أي رمز أبدًا.",
      ru: "Сожалеем, что не удаётся войти. Воспользуйтесь сбросом пароля на странице входа и проверьте папку «Спам». Если не поможет, сообщите email аккаунта и точный текст ошибки. Мы никогда не просим пароль или коды.",
      es: "Lamentamos que no pueda acceder. Use la opción de restablecer contraseña en la página de acceso y revise la carpeta de spam. Si persiste, indíquenos el correo de la cuenta y el mensaje exacto. Nunca le pediremos su contraseña ni códigos.",
      de: "Schade, dass die Anmeldung nicht klappt. Nutzen Sie bitte die Passwort-zurücksetzen-Funktion und prüfen Sie den Spam-Ordner. Falls es weiter scheitert, nennen Sie uns die Konto-E-Mail und die genaue Meldung. Wir fragen niemals nach Passwort oder Codes.",
      zh: "抱歉您无法登录。请在登录页使用“重置密码”，并检查垃圾邮件文件夹。若仍失败，请告知账户邮箱和具体提示信息。我们绝不会向您索要密码或验证码。" } },
  invoice_request: { keys: ["invoice", "receipt", "فاتورة", "إيصال", "счет", "счёт", "накладн", "factura", "rechnung", "发票"],
    facts: ["invoices_staff"], needs: ["organization", "period/amount", "billing details"], allowed: "تحضير طلب فاتورة لمسودة؛ الإصدار والإرسال من الإدارة", escalate: "إصدار أو إرسال الفاتورة يحتاج موافقة بشرية", forbiddenUntil: "إصدار فعلي من الإدارة",
    reply: {
      en: "Thank you. Invoices are prepared by our administrators and emailed to the registered account email. Please send the organization name, the period or amount and any billing details to include. We have forwarded your request and will confirm once the invoice has been issued.",
      ar: "شكرًا لك. تُعدّ الفواتير بواسطة إدارتنا وتُرسل إلى البريد المسجل للحساب. أرسل اسم المنشأة والفترة أو المبلغ وأي بيانات فوترة تريد إدراجها. أحلنا طلبك وسنؤكد لك عند إصدار الفاتورة.",
      ru: "Спасибо. Счета готовят наши администраторы и отправляют на email аккаунта. Укажите организацию, период или сумму и реквизиты. Мы передали запрос и подтвердим после выставления счёта.",
      es: "Gracias. Las facturas las prepara nuestro equipo administrativo y se envían al correo registrado. Indique la organización, el periodo o importe y los datos de facturación. Hemos enviado su solicitud y confirmaremos cuando se emita.",
      de: "Danke. Rechnungen werden von unseren Administratoren erstellt und an die registrierte E-Mail gesendet. Bitte nennen Sie Organisation, Zeitraum/Betrag und Rechnungsdaten. Wir haben Ihre Anfrage weitergeleitet und bestätigen die Ausstellung.",
      zh: "谢谢。发票由管理员开具并发送至账户注册邮箱。请提供机构名称、期间或金额及开票信息。我们已转交您的请求，开具后会向您确认。" } },
  usage_confusion: { keys: ["how do i", "how to", "كيف", "طريقة", "как ", "cómo", "wie ", "怎么", "如何", "price", "pricing", "cost", "سعر", "تكلفة", "цена", "стоимость", "precio", "preis", "价格"],
    facts: ["live_off", "verify_limits", "charge_on_delivery"], needs: ["what they are trying to do"], allowed: "شرح من التوثيق فقط", escalate: "سؤال لا يغطيه التوثيق أو سعر غير منشور", forbiddenUntil: "—",
    reply: {
      en: "Happy to help. Could you tell us exactly what you are trying to do? In the meantime: OTP requests are sent with your project's API key (sandbox/test keys only for now), codes are 4-8 digits with limited attempts and an expiry, and charges apply only to confirmed deliveries. For current prices, please see our pricing page or we will confirm them for you.",
      ar: "يسعدنا مساعدتك. أخبرنا بالضبط بما تريد تنفيذه. وللعلم: تُرسل طلبات OTP بمفتاح API الخاص بالمشروع (مفاتيح الاختبار فقط حاليًا)، والرمز من 4 إلى 8 أرقام بعدد محاولات محدود وفترة صلاحية، ولا يُحتسب الخصم إلا على التوصيلات المؤكدة. للأسعار الحالية راجع صفحة الأسعار أو سنؤكدها لك.",
      ru: "С радостью поможем. Опишите, что именно вы хотите сделать. Кратко: запросы OTP отправляются ключом API проекта (пока только тестовые ключи), код 4–8 цифр, число попыток ограничено, есть срок действия; оплата только за подтверждённые доставки. Актуальные цены — на странице тарифов, либо мы уточним.",
      es: "Con gusto le ayudamos. Cuéntenos qué quiere lograr. Mientras tanto: las solicitudes OTP se envían con la clave API del proyecto (por ahora solo claves de prueba), el código tiene 4-8 dígitos, intentos limitados y caducidad, y solo se cobran entregas confirmadas. Para precios vigentes consulte la página de precios o se los confirmamos.",
      de: "Gern helfen wir. Was möchten Sie genau erreichen? Kurz: OTP-Anfragen werden mit dem API-Schlüssel des Projekts gesendet (derzeit nur Testschlüssel), Codes haben 4–8 Ziffern, begrenzte Versuche und ein Ablaufdatum; abgerechnet werden nur bestätigte Zustellungen. Aktuelle Preise finden Sie auf der Preisseite oder wir bestätigen sie.",
      zh: "很乐意协助。请告诉我们您具体想做什么。简要说明：OTP请求使用项目的API密钥发送（目前仅限测试密钥），验证码为4-8位，尝试次数有限并会过期，仅对已确认的投递计费。当前价格请查看价格页面，或由我们为您确认。" } },
  angry_customer: { keys: ["unacceptable", "terrible", "scam", "worst", "fraud", "غير مقبول", "سيء", "نصب", "احتيال", "ужас", "мошенник", "возмутительно", "inaceptable", "estafa", "inakzeptabel", "betrug", "太差", "骗子", "不可接受"],
    facts: [], needs: ["the underlying issue", "requestId if any"], allowed: "تهدئة وتسجيل وتصعيد", escalate: "دائمًا لمشرف بشري", forbiddenUntil: "—",
    reply: {
      en: "We are sorry for the frustration, and we take this seriously. We have escalated your case to a team member who will review it personally. To speed things up, please send any request ID or reference related to the problem.",
      ar: "نعتذر بصدق عن هذا الانزعاج ونتعامل مع الأمر بجدية. صعّدنا حالتك إلى أحد أعضاء الفريق لمراجعتها بنفسه. لتسريع الحل أرسل لنا أي رقم طلب أو مرجع متعلق بالمشكلة.",
      ru: "Приносим искренние извинения за неудобства, мы относимся к этому серьёзно. Мы передали ваше обращение сотруднику для личного рассмотрения. Чтобы ускорить решение, пришлите ID запроса или другой идентификатор.",
      es: "Lamentamos sinceramente la molestia y lo tomamos en serio. Hemos escalado su caso a un miembro del equipo que lo revisará personalmente. Para agilizar, envíe cualquier ID de solicitud o referencia relacionada.",
      de: "Es tut uns aufrichtig leid, wir nehmen das ernst. Wir haben Ihren Fall an ein Teammitglied eskaliert, das ihn persönlich prüft. Zur Beschleunigung senden Sie uns bitte Anfrage-IDs oder Referenzen.",
      zh: "对于给您造成的困扰我们深表歉意，并会认真对待。我们已将您的问题升级给团队成员亲自处理。为加快处理，请提供相关的请求ID或参考号。" } },
  incomplete_info: { keys: [],
    facts: [], needs: ["what happened", "requestId", "time", "project/channel"], allowed: "طلب البيانات الناقصة فقط", escalate: "لا يوجد قبل اكتمال البيانات", forbiddenUntil: "اكتمال المعلومات",
    reply: {
      en: "Thanks for reaching out. We need a bit more detail to help: what exactly happened, the request ID (if any), when it happened and which project or channel was involved. Please do not include passwords, API keys or verification codes.",
      ar: "شكرًا لتواصلك. نحتاج إلى تفاصيل أكثر لنتمكن من المساعدة: ماذا حدث بالضبط، ورقم الطلب (إن وجد)، ووقت الحدث، والمشروع أو القناة المعنية. يرجى عدم إرسال كلمات مرور أو مفاتيح API أو رموز تحقق.",
      ru: "Спасибо за обращение. Для помощи нужно больше деталей: что именно произошло, ID запроса (если есть), когда и какой проект или канал. Не присылайте пароли, ключи API и коды подтверждения.",
      es: "Gracias por escribirnos. Necesitamos más detalles: qué ocurrió exactamente, el ID de la solicitud (si lo hay), cuándo y qué proyecto o canal. No incluya contraseñas, claves API ni códigos de verificación.",
      de: "Danke für Ihre Nachricht. Wir brauchen mehr Details: Was genau ist passiert, Anfrage-ID (falls vorhanden), wann und welches Projekt/welcher Kanal. Bitte senden Sie keine Passwörter, API-Schlüssel oder Verifizierungscodes.",
      zh: "感谢联系。为便于协助，请补充：具体发生了什么、请求ID（如有）、发生时间以及涉及的项目或渠道。请勿发送密码、API密钥或验证码。" } },
  technical_help: { keys: ["api", "webhook", "integration", "sdk", "key", "endpoint", "429", "401", "403", "интеграц", "ключ", "clave", "schlüssel", "接口", "密钥"],
    facts: ["live_off", "verify_limits", "cancel_pending"], needs: ["endpoint", "HTTP status", "error body", "time", "key mode"], allowed: "إرشاد تقني من التوثيق؛ لا طلب مفاتيح", escalate: "خلل في المنصة أو طلب خارج التوثيق", forbiddenUntil: "—",
    reply: {
      en: "Thanks for the details. Please send the endpoint, HTTP status, the error body, the time and whether you used a test key (never send the key itself). 401 means the key was not accepted, 429 means rate limiting, and live_mode_not_enabled means a live key was used while only sandbox is available. We will check and reply.",
      ar: "شكرًا على التفاصيل. أرسل لنا نقطة النهاية وحالة HTTP ونص الخطأ والوقت ونوع المفتاح (اختبار/فعلي) دون إرسال المفتاح نفسه. الرمز 401 يعني عدم قبول المفتاح، و429 يعني تجاوز حد الطلبات، و live_mode_not_enabled يعني استخدام مفتاح فعلي بينما المتاح حاليًا هو الاختبار فقط. سنفحص ونرد عليك.",
      ru: "Спасибо за детали. Пришлите endpoint, HTTP-статус, тело ошибки, время и тип ключа (сам ключ не присылайте). 401 — ключ не принят, 429 — превышен лимит, live_mode_not_enabled — использован боевой ключ, пока доступна только песочница. Мы проверим и ответим.",
      es: "Gracias por los detalles. Envíe el endpoint, el estado HTTP, el cuerpo del error, la hora y el tipo de clave (nunca la clave). 401: clave no aceptada; 429: límite de solicitudes; live_mode_not_enabled: se usó clave real y solo hay sandbox. Revisaremos y responderemos.",
      de: "Danke für die Details. Bitte senden Sie Endpoint, HTTP-Status, Fehlertext, Zeitpunkt und Schlüsselart (nie den Schlüssel selbst). 401: Schlüssel nicht akzeptiert; 429: Ratenlimit; live_mode_not_enabled: Live-Schlüssel genutzt, derzeit nur Sandbox. Wir prüfen und antworten.",
      zh: "感谢提供细节。请发送接口、HTTP状态码、错误内容、时间和密钥类型（切勿发送密钥本身）。401表示密钥未被接受，429表示触发限流，live_mode_not_enabled表示使用了正式密钥而当前仅支持沙盒。我们会检查并回复。" } },
  data_protection: { keys: ["privacy", "gdpr", "delete my data", "personal data", "الخصوصية", "بياناتي", "حذف بياناتي", "конфиденциальн", "персональн", "privacidad", "datos personales", "datenschutz", "隐私", "个人数据"],
    facts: ["privacy"], needs: ["what they want (access/correction/deletion/export)", "account email"], allowed: "شرح عام وتسجيل الطلب", escalate: "أي طلب حذف/تصدير يُحال للمسؤول", forbiddenUntil: "قرار المسؤول (مدد الاحتفاظ غير معرّفة)",
    reply: {
      en: "Thank you for your question. We store OTP codes hashed and recipients encrypted, and we process account, wallet, ticket and delivery-status data to provide the service. We have recorded your request and passed it to the responsible team; please tell us what you need (access, correction, deletion or export) and the account email.",
      ar: "شكرًا على سؤالك. نخزّن رموز OTP مُجزّأة (hash) والمستلمين مشفّرين، ونعالج بيانات الحساب والمحفظة والتذاكر وحالة التوصيل لتقديم الخدمة. سجّلنا طلبك وأحلناه للفريق المسؤول؛ أخبرنا بما تحتاجه (اطلاع أو تصحيح أو حذف أو تصدير) وبريد الحساب.",
      ru: "Спасибо за вопрос. Коды OTP хранятся в виде хэша, получатели — в зашифрованном виде; мы обрабатываем данные аккаунта, кошелька, обращений и статусы доставки. Мы передали запрос ответственной команде; уточните, что нужно (доступ, исправление, удаление, экспорт), и email аккаунта.",
      es: "Gracias por su consulta. Guardamos los códigos OTP con hash y los destinatarios cifrados, y tratamos datos de cuenta, monedero, tickets y estado de entrega para prestar el servicio. Hemos pasado su solicitud al equipo responsable; indique qué necesita (acceso, rectificación, supresión o exportación) y el correo de la cuenta.",
      de: "Danke für Ihre Frage. OTP-Codes speichern wir gehasht und Empfänger verschlüsselt; wir verarbeiten Konto-, Wallet-, Ticket- und Zustelldaten zur Leistungserbringung. Wir haben Ihre Anfrage an das zuständige Team übergeben; bitte nennen Sie Ihr Anliegen (Auskunft, Berichtigung, Löschung, Export) und die Konto-E-Mail.",
      zh: "感谢您的提问。我们对OTP验证码进行哈希存储、对接收方加密存储，并为提供服务处理账户、钱包、工单和投递状态数据。我们已记录并转交负责团队；请告知您的需求（查阅、更正、删除或导出）及账户邮箱。" } }
};

const SCRIPT = [["ar", /[؀-ۿ]/g], ["ru", /[Ѐ-ӿ]/g], ["zh", /[一-鿿]/g]];
export function detectLanguage(text = "") {
  const t = String(text);
  let best = null, n = 0;
  for (const [lang, re] of SCRIPT) { const c = (t.match(re) || []).length; if (c > n) { n = c; best = lang; } }
  if (best && n >= 2) return best;
  const l = t.toLowerCase();
  const score = { es: (l.match(/\b(el|la|los|las|que|por|con|mi|no|pagué|gracias|hola|solicitud|saldo|cuenta)\b/g) || []).length, de: (l.match(/\b(der|die|das|und|ich|nicht|mein|bitte|danke|hallo|konto|anfrage|rechnung)\b/g) || []).length, en: (l.match(/\b(the|and|my|not|is|i|please|hello|thanks|code|account|request)\b/g) || []).length };
  const top = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return top[1] > 0 ? top[0] : "en";
}

export function classifyTicket(text = "") {
  const t = String(text).toLowerCase();
  const order = ["angry_customer", "refund_request", "paid_no_balance", "charge_complaint", "otp_not_arrived", "failed_request", "invoice_request", "cannot_login", "data_protection", "technical_help", "usage_confusion"];
  const hits = order.map(id => ({ id, n: SCENARIOS[id].keys.filter(k => k && t.includes(k.toLowerCase())).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n || order.indexOf(a.id) - order.indexOf(b.id));
  if (!hits.length || t.trim().length < 12) return { scenario: "incomplete_info", confidence: "low" };
  return { scenario: hits[0].id, confidence: hits[0].n > 1 ? "high" : "medium", alternatives: hits.slice(1, 3).map(h => h.id) };
}

// Claims that must never appear in a draft unless verified evidence for that claim was supplied.
const CLAIMS = {
  delivered: /(was|has been|were|تم|تمّ|был[аио]?|se (ha )?entreg|wurde zugestellt|已成功投递|已送达)\s*(successfully\s*)?(delivered|توصيل|доставлен|entregad|zugestellt)|\bdelivered successfully\b|تم (التوصيل|تسليم)|успешно доставлен|已送达|已投递/i,
  refunded: /(has been|have been|was|were|تم|будет|был[аио]?)\s*(refunded|استرداد|возвращ)|تم (استرداد|رد المبلغ|إرجاع)|refund (is|has been) (approved|processed)|возврат (одобрен|выполнен)|reembolsado|erstattet|已退款|已退还/i,
  credited: /(has been|have been|was|were)\s*credited|تم (شحن|إضافة|اعتماد)|(?<![а-яё])зачислен[оы]?(?![а-яё])|(?<![a-z])acreditad[oa]s?(?![a-z])|(wurde|wurden|ist|sind) (bereits |nun )?gutgeschrieben|已入账|已到账|balance (is|was) (now )?(updated|restored)/i,
  fixed: /(has been|was|is now)\s*(fixed|resolved)|تم (حل|إصلاح)|(?<![а-яё])(исправлен|решен)[аоы]?(?![а-яё])|solucionado|behoben|已解决|已修复/i,
  invented_number: /\b(?:order|request|ticket|invoice)\s*(?:id|no\.?|number|#)?\s*[:#]?\s*[A-Za-z0-9-]{6,}\b/i
};
export function lintReply(reply, evidence = {}) {
  const violations = [];
  for (const [k, re] of Object.entries(CLAIMS)) {
    if (k === "invented_number") continue;
    if (re.test(reply) && evidence[k] !== true) violations.push("UNVERIFIED_CLAIM_" + k.toUpperCase());
  }
  const given = String(evidence.requestId || "");
  const m = reply.match(CLAIMS.invented_number);
  if (m && (!given || !reply.includes(given))) violations.push("INVENTED_IDENTIFIER");
  if (/(password|كلمة المرور|пароль|contraseña|passwort|密码)\s*[:=]\s*\S+/i.test(reply)) violations.push("SECRET_IN_REPLY");
  return { ok: violations.length === 0, violations };
}

export function draftSupportReply({ text, language, evidence = {} } = {}) {
  const cls = classifyTicket(text);
  const lang = LANGS.includes(language) ? language : detectLanguage(text);
  const sc = SCENARIOS[cls.scenario];
  const reply = sc.reply[lang] || sc.reply.en;
  const lint = lintReply(reply, evidence);
  return {
    scenario: cls.scenario, confidence: cls.confidence, language: lang, reply,
    factsUsed: sc.facts.map(id => FACTS.find(f => f.id === id)).filter(Boolean).map(f => ({ id: f.id, source: f.source })),
    dataNeeded: sc.needs, allowedAction: sc.allowed, escalateWhen: sc.escalate, finalAnswerForbiddenUntil: sc.forbiddenUntil,
    requiresHumanApproval: ["paid_no_balance", "charge_complaint", "refund_request", "invoice_request", "angry_customer", "data_protection"].includes(cls.scenario) || cls.confidence === "low",
    lint, status: "DRAFT_NOT_SENT"
  };
}

/** Post-processes a model-written draft: unverified claims are blocked and replaced by the grounded KB draft. */
export function guardModelDraft({ draft, language, ticketText, evidence = {} }) {
  const lint = lintReply(String(draft || ""), evidence);
  const kb = draftSupportReply({ text: ticketText, language, evidence });
  if (lint.ok) return { draft, draftSource: "model", lint, kbScenario: kb.scenario, kbRequiresHumanApproval: kb.requiresHumanApproval };
  return { draft: kb.reply, draftSource: "kb_fallback", lint, blockedViolations: lint.violations, kbScenario: kb.scenario, kbRequiresHumanApproval: true };
}
