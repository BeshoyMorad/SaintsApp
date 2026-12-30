# تطييب أجساد القديسين (SaintsApp)

تطبيق ويب (PWA) لتنظيم كسوات أجساد القديسين في الكنيسة: ٤٨ قديسًا بأعيادهم القبطية والميلادية، طابور حجز لكل قديس، مخزون داخلي وخارجي، توزيع عادل، مدفوعات، وقائمة شراء. يشتغل بدون إنترنت ويتزامن مع **Google Sheets مباشرة بدون أي سيرفر**.

بدون build وبدون مكتبات: HTML وCSS وJavaScript (ES modules) فقط.

## التشغيل محليًا

```bash
npm run serve        # http://localhost:8080
npm test             # 43 اختبار (المنطق، المزامنة، الإشعارات، ملفات الـ cache)
```

## النشر على GitHub Pages

1. ارفع المشروع على `main`.
2. من **Settings › Pages** اختر **Source: GitHub Actions**.
3. أي push بعد كده بيشغّل الاختبارات وينشر الموقع (`.github/workflows/deploy.yml`).
4. الموقع هيكون على `https://beshoymorad.github.io/SaintsApp/`.

## تثبيته على التليفون

- **iPhone:** افتح الرابط في Safari › مشاركة › *Add to Home Screen*.
- **Android:** افتح الرابط في Chrome › القائمة › *Install app*.

## الربط مع Google Sheets

1. في [Google Cloud Console](https://console.cloud.google.com): أنشئ مشروعًا وفعّل **Google Sheets API**.
2. أنشئ **Service Account** ونزّل مفتاح **JSON**.
3. افتح الشيت وشاركه كـ **Editor** مع `client_email` الموجود في الملف.
4. في التطبيق: **الإعدادات › الربط مع Google Sheets**: الصق رابط الشيت واختر ملف المفتاح.

التبويبات بتتعمل تلقائيًا (`saints, feasts, people, reservations, payments, events, allocations, inventory_log, shopping_list, settings`) وبنفس أعمدة النسخة القديمة، فالشيت الحالي يشتغل زي ما هو.

**الأمان:** الموقع عام، فالمفتاح **لا يوجد في الكود أبدًا**. بيتلصق مرة واحدة على كل جهاز ويتحفظ في تخزين المتصفح (IndexedDB) فقط. لا تعمل commit لملف المفتاح (`.gitignore` بيمنع الأسماء المعروفة). الـ Service Account بيوصل لهذا الشيت فقط.

**المزامنة:** على مستوى الصف، آخر تعديل (`updated_at`) هو اللي يكسب. تعديل خلية بخط اليد في الشيت بيتقبل، وصف جديد بتكتبه بإيدك في الشيت (من غير id) بيتكمّل تلقائيًا. بتشتغل عند فتح التطبيق، وعند الرجوع له، وعند رجوع النت، كل ٥ دقايق، وبعد ٨ ثواني من آخر تعديل.

## الإشعارات (بدائل الإشعارات الأصلية)

الـ PWA ما بيقدرش يستقبل push وهو مقفول من غير سيرفر، فالتذكيرات متقسمة على ٤ طرق تكمّل بعض:

| الطريقة | بتشتغل والتطبيق مقفول؟ | iPhone | Android |
|---|---|---|---|
| تذكيرات الصفحة الرئيسية | لا (بتظهر لما تفتحه) | ✓ | ✓ |
| إشعارات المتصفح + Periodic Background Sync | Android فقط (Chrome، التطبيق متثبّت) | عند الفتح | ✓ |
| ملف تقويم `.ics` بتنبيهات | **نعم، وبدون إنترنت** | ✓ | ✓ |
| **ntfy** عبر GitHub Actions كل صباح | **نعم** | ✓ | ✓ |

### ntfy (الأضمن)
1. نزّل تطبيق **ntfy** واشترك في topic سري (الإعدادات › "توليد / نسخ topic").
2. في المستودع: **Settings › Secrets and variables › Actions** وأضف:
   - `SHEET_ID`: رابط الشيت أو الـ id
   - `SA_JSON`: محتوى ملف المفتاح كامل
   - `NTFY_TOPIC`: اسم الـ topic
3. شغّل **Actions › Daily reminders (ntfy) › Run workflow** للتجربة. بعد كده بيشتغل كل يوم ٦ص UTC.

`SA_JSON` في الـ secrets مش بيظهر لأحد. أسماء الـ topics على ntfy.sh عامة، فاختار اسم عشوائي طويل.

## هيكل المشروع

```
index.html, sw.js, manifest.webmanifest   الصفحة والـ service worker
css/app.css                                التصميم (RTL)
js/coptic.js dates.js allocation.js payments.js arabic.js validate.js   منطق نقي
js/store.js ops.js                         البيانات والعمليات (IndexedDB)
js/mapping.js sync.js sheets.js jwt.js     المزامنة مع Google Sheets (WebCrypto)
js/reminders.js                            التذكيرات + ملف التقويم + ملخص ntfy
js/views/*.js, js/app.js                   الشاشات والـ router
scripts/notify.mjs                         وظيفة ntfy اليومية   scripts/make-icons.py  الأيقونات
tests/                                     node --test
```

النسخة القديمة (React Native / Expo) محفوظة في الفرع `rn-archive` على جهاز المطوّر.

## قواعد العمل

- الأقل استلامًا للكسوات يأخذ الدور أولًا (التاريخ + الخطة الحالية)، وعند التعادل الأقدم حجزًا. بيتعاد الحساب بعد كل كسوة.
- المخزون الداخلي مشترك، والخارجي لكل قديس. كل تغيير بيتسجل في `inventory_log`.
- تنبيه الشراء بيشتغل للمخزون اللي اتسجل له حركة قبل كده بس (عشان التثبيت الجديد ما يغرقش القايمة)، وبيتشال لوحده لما يتعبّى.
- سعر الكسوة (الافتراضي ٢٥٠ ج) بيتغير من الإعدادات، والمتبقي = السعر × عدد الكسوات − المدفوع.
