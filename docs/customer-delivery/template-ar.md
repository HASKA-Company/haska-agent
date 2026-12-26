# قوالب رسائل تسليم منتجات API لعملاء متجر HASKA Store (العربية)

> **إرشادات لاستخدام Claude عند تجهيز رسالة التسليم:**
> - استبدل القيم داخل الأقواس `[...]` بالبيانات الفعلية للطلب.
> - لا تفترض توافق جميع الباقات مع كل أدوات البرمجة؛ اذكر فقط الأدوات والبروتوكولات المتوافقة فعليًا مع الباقة المشتراة.
> - تأكد من وجود إصدار مستقر منشور في صفحة GitHub Releases قبل تضمين رابط التحميل المباشر.

---

## القالب 1: تسليم مفتاح/كود MiraiAPI

السلام عليكم ورحمة الله وبركاته، شكرًا لتسوقك من **HASKA Store** 🌟

تم تجهيز طلبك بنجاح، وإليك تفاصيل المنتج:

### 1) تفاصيل المنتج
- **المزود / المنتج:** MiraiAPI (`[اسم الباقة]`)
- **الرصيد / الحصة:** `[مثال: $10 / X مليون توكن]`
- **مدة الصلاحية:** `[مثال: 30 يومًا من تاريخ التفعيل]`
- **البروتوكولات المتوافقة فعليًا:** `[مثال: OpenAI-compatible (/v1/chat/completions) و/أو Anthropic Messages (/v1/messages) بحسب الباقة]`
- **كود التفعيل (Voucher / CDK) أو المفتاح:**
  `[CODE_OR_API_KEY]`

### 2) طريقة التفعيل والاستخدام المعتاد
1. افتح لوحة MiraiAPI لتفعيل الكود: `https://miraiapi.com/usage/#redeem`
2. أنشئ مفتاح API الخاص بك من صفحة الإعدادات: `https://miraiapi.com/usage/#config`
3. يمكنك استخدام المفتاح بالطريقة المعتادة مع الأدوات المتوافقة مع باقتك:
   - **Base URL (OpenAI-compatible):** `https://api.miraiapi.com/v1`
   - **Base URL (Anthropic-compatible):** `https://api.miraiapi.com`
   - **ترويسة المصادقة:** `Authorization: Bearer <API_KEY>` (أو `x-api-key` لبروتوكول Anthropic)

### 3) خيار إضافي مجاني: HASKA Agent
نوفر لك أيضًا **HASKA Agent** كخيار إضافي **مجاني ومفتوح المصدر** لسطح المكتب والتيرمنال (يدعم العربية والإنجليزية وMiraiAPI وMWAPI وAnthropic وOpenAI وأي مفتاح API آخر تملكه دون أي تقييد بمتجرنا):

- **مستودع GitHub الرسمي:** https://github.com/HASKA-Company/haska-agent
- **تحميل الإصدار المستقر:** https://github.com/HASKA-Company/haska-agent/releases/latest
- **دليل إعداد MiraiAPI السريع:** https://github.com/HASKA-Company/haska-agent/blob/main/docs/providers/miraiapi.md

**ملاحظة خصوصية:** يتصل HASKA Agent مباشرة من جهازك إلى خوادم المزود الذي تختاره دون تمرير محادثاتك أو مفاتيحك عبر خوادم HASKA.

نتمنى لك تجربة ممتازة، وفريق دعم HASKA Store حاضر لمساعدتك في أي وقت.

---

## القالب 2: تسليم مفتاح/كود MWAPI

السلام عليكم ورحمة الله وبركاته، شكرًا لتسوقك من **HASKA Store** 🌟

تم تجهيز طلبك بنجاح، وإليك كافة التفاصيل:

### 1) تفاصيل المنتج
- **المزود / المنتج:** MWAPI (`[اسم الباقة]`)
- **الرصيد / الحصة:** `[الرصيد أو الحصة الفعلية]`
- **مدة الصلاحية:** `[مدة الصلاحية الفعلية]`
- **البروتوكولات المتوافقة فعليًا:** `[مثال: Anthropic Messages (/v1/messages) و/أو OpenAI-compatible (/v1/chat/completions) بحسب الباقة]`
- **كود التفعيل / المفتاح:**
  `[CODE_OR_API_KEY]`

### 2) طريقة التفعيل والاستخدام المعتاد
1. فعّل الكود أو استخرج مفتاحك من بوابة MWAPI (`https://mwapi.dev`).
2. يمكنك استخدام المفتاح مع أي أداة متوافقة مع بروتوكول باقتك:
   - **Base URL (Anthropic Messages):** `https://api.mwapi.dev`
   - **Base URL (OpenAI-compatible):** `https://api.mwapi.dev/v1`
   - **المصادقة:** `Authorization: Bearer <API_KEY>`

### 3) خيار إضافي مجاني: HASKA Agent
يمكنك أيضًا تشغيل مفتاحك فورًا عبر **HASKA Agent** المجاني ومفتوح المصدر (سطح المكتب وCLI)، مع دعم استبدال المفاتيح في أي وقت واستخدام مفاتيح من أي مزود آخر بحرية تامة:

- **مستودع GitHub الرسمي:** https://github.com/HASKA-Company/haska-agent
- **تحميل الإصدار المستقر:** https://github.com/HASKA-Company/haska-agent/releases/latest
- **دليل إعداد MWAPI السريع:** https://github.com/HASKA-Company/haska-agent/blob/main/docs/providers/mwapi.md

فريق HASKA Store يتمنى لك كل التوفيق!
