/**
 * تطييب أجساد القديسين — سيرفر Google Apps Script
 * الشيت هو قاعدة البيانات. التطبيق بيكلم السيرفر ده بس (من غير أي مفتاح Service Account).
 *
 * أول مرة:  1) افتح الشيت  ›  Extensions  ›  Apps Script  والصق الملف ده مكان الموجود.
 *           2) شغّل الدالة setup() ووافق على الصلاحيات.
 *           3) Deploy  ›  New deployment  ›  Web app  ( Execute as: Me — Who has access: Anyone )
 *           4) حط لينك الـ /exec في docs/config.js وادخل من التطبيق بـ admin / 12345678 وغيّر الباسورد.
 * "Anyone" آمنة لأن السيرفر بيرفض أي طلب من غير تسجيل دخول.
 * مفيش أسرار مكتوبة في الملف: الباسورد متخزن مشفّر (salt + HMAC) في Script Properties.
 * نسيت الباسورد؟ شغّل resetAdmin() من المحرر وهيرجع admin / 12345678.
 */

/* ---------- إعدادات (عدّلها في المحرر بعد اللصق، وبعدها شغّل setup تاني) ---------- */
var REMINDER_HOUR = 9;          // ساعة التذكير اليومي (بتوقيت المشروع: خليه Africa/Cairo)
var REMINDER_EMAILS = '';       // إيميلات تستقبل التذكير مفصولة بفاصلة. فاضي = صاحب السكريبت
var NTFY_TOPIC = '';            // اختياري: اسم topic في تطبيق ntfy (اكتب اسم طويل عشوائي). فاضي = مفيش
var CAIRO = 'Africa/Cairo';
var API_VERSION = 2;
var TOKEN_DAYS = 90;            // مدة بقاء تسجيل الدخول على الجهاز
var DEFAULT_USER = 'admin';
var DEFAULT_PASSWORD = '12345678';
var HASH_ROUNDS = 200;

/* نفس تبويبات وأعمدة js/mapping.js (فيه اختبار بيتأكد إنهم متطابقين). الترتيب هو ترتيب الأعمدة في الشيت. */
var TABS = {
  saints: ['id', 'no', 'name', 'notes', 'ext_burgundy', 'ext_white', 'ext_low_threshold', 'needs_purchase', 'active', 'updated_at', 'deleted'],
  feasts: ['id', 'saint_id', 'calendar', 'month', 'day', 'label', 'updated_at', 'deleted'],
  people: ['id', 'name', 'phone', 'notes', 'updated_at', 'deleted'],
  reservations: ['id', 'saint_id', 'person_id', 'qty', 'created_at', 'status', 'note', 'updated_at', 'deleted'],
  payments: ['id', 'reservation_id', 'person_id', 'amount', 'paid_at', 'note', 'updated_at', 'deleted'],
  events: ['id', 'saint_id', 'date', 'note', 'deduct_stock', 'updated_at', 'deleted'],
  allocations: ['id', 'event_id', 'reservation_id', 'person_id', 'saint_id', 'color', 'qty', 'updated_at', 'deleted'],
  inventory_log: ['id', 'ts', 'scope', 'saint_id', 'color', 'delta', 'reason', 'event_id', 'updated_at', 'deleted'],
  shopping_list: ['id', 'kind', 'saint_id', 'reason', 'created_at', 'resolved', 'updated_at', 'deleted'],
  settings: ['key', 'value', 'updated_at']
};
var TEXT_COLUMNS = { people: ['phone'] };   // التليفونات تفضل نص (الصفر في الأول ميتشالش)

/* ---------- إعداد أول مرة ---------- */
function setup() {
  ensureTabs_();
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('ACCESS_CODE');   // نسخة قديمة كانت بتستخدم كود دخول
  if (!props.getProperty('ADMIN_HASH')) {
    initAdmin_();
    Logger.log('اسم الدخول: ' + DEFAULT_USER + '   الباسورد: ' + DEFAULT_PASSWORD + '   (غيّره من التطبيق بعد أول دخول)');
  } else {
    Logger.log('حساب الدخول موجود بالفعل. لو نسيت الباسورد شغّل resetAdmin.');
  }
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyReminders') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyReminders').timeBased().everyDays(1).atHour(REMINDER_HOUR).create();
  Logger.log('تم. التذكير اليومي الساعة ' + REMINDER_HOUR + ' (اتأكد إن Time zone المشروع Africa/Cairo).');
}

/** بيرجّع الدخول لـ admin / 12345678 (لو نسيت الباسورد) ويفصل كل الأجهزة. */
function resetAdmin() {
  initAdmin_();
  Logger.log('رجع الدخول لـ ' + DEFAULT_USER + ' / ' + DEFAULT_PASSWORD + '. غيّر الباسورد من التطبيق.');
}

/* ---------- الدخول ---------- */
function props_() { return PropertiesService.getScriptProperties(); }
function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}
function hmac_(text) {
  return hex_(Utilities.computeHmacSha256Signature(text, props_().getProperty('SECRET'), Utilities.Charset.UTF_8));
}
function hashPassword_(password, salt) {
  var h = salt + password;
  for (var i = 0; i < HASH_ROUNDS; i++) h = hmac_(h + salt);
  return h;
}
function normUser_(u) { return String(u || '').trim().toLowerCase(); }

/** بيحفظ اسم الدخول والباسورد (مشفّر) ويرفع رقم النسخة عشان تتلغي الجلسات القديمة. */
function saveAdmin_(user, password, isDefault) {
  var p = props_();
  if (!p.getProperty('SECRET')) p.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  var salt = Utilities.getUuid();
  p.setProperty('ADMIN_USER', normUser_(user));
  p.setProperty('ADMIN_SALT', salt);
  p.setProperty('ADMIN_HASH', hashPassword_(String(password), salt));
  p.setProperty('ADMIN_VER', String((Number(p.getProperty('ADMIN_VER')) || 0) + 1));
  p.setProperty('ADMIN_DEFAULT', isDefault ? '1' : '0');
}
function initAdmin_() { saveAdmin_(DEFAULT_USER, DEFAULT_PASSWORD, true); }

function token_() {
  var body = props_().getProperty('ADMIN_VER') + '|' + (Date.now() + TOKEN_DAYS * 864e5);
  return body + '|' + hmac_(body);
}
function tokenValid_(token) {
  var p = String(token || '').split('|');
  if (p.length !== 3 || !props_().getProperty('SECRET') || hmac_(p[0] + '|' + p[1]) !== p[2]) return false;
  return Number(p[1]) >= Date.now() && p[0] === props_().getProperty('ADMIN_VER');
}
function mustChange_() { return props_().getProperty('ADMIN_DEFAULT') === '1'; }

function login_(req) {
  var cache = CacheService.getScriptCache();
  var fails = Number(cache.get('fails')) || 0;
  if (fails >= 10) return { ok: false, code: 'LOCKED', error: 'محاولات كتير غلط. استنى ربع ساعة.' };
  var p = props_();
  var hash = p.getProperty('ADMIN_HASH');
  if (!hash) return { ok: false, code: 'SETUP', error: 'السيرفر لسه ما اتعملوش setup. شغّل الدالة setup من محرر Apps Script.' };
  if (normUser_(req.username) !== p.getProperty('ADMIN_USER') || hashPassword_(String(req.password || ''), p.getProperty('ADMIN_SALT')) !== hash) {
    cache.put('fails', String(fails + 1), 900);
    return { ok: false, code: 'LOGIN', error: 'اسم الدخول أو الباسورد غلط' };
  }
  cache.remove('fails');
  return { ok: true, token: token_(), user: p.getProperty('ADMIN_USER'), mustChange: mustChange_() };
}

function changePassword_(req) {
  var p = props_();
  if (hashPassword_(String(req.old || ''), p.getProperty('ADMIN_SALT')) !== p.getProperty('ADMIN_HASH')) throw new Error('الباسورد الحالي غلط');
  var user = normUser_(req.username || p.getProperty('ADMIN_USER'));
  var pw = String(req.password || '');
  if (user.length < 3 || user.length > 40) throw new Error('اسم الدخول من 3 إلى 40 حرف');
  if (pw.length < 6) throw new Error('الباسورد لازم 6 حروف أو أرقام على الأقل');
  if (pw === DEFAULT_PASSWORD) throw new Error('اختار باسورد غير الافتراضي');
  saveAdmin_(user, pw, false);
  return { ok: true, token: token_(), user: user, mustChange: false };
}

/** بينشئ التبويبات الناقصة (RTL + أول صف مثبّت) ويكتب العناوين، ولا يمس تبويب موجود فيه بيانات. */
function ensureTabs_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABS).forEach(function (name) {
    var cols = TABS[name];
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.setRightToLeft(true);
      sh.setFrozenRows(1);
    }
    var head = sh.getLastRow() > 0 ? sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0] : [];
    var empty = head.every(function (v) { return v === '' || v === null; });
    if (empty) sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    (TEXT_COLUMNS[name] || []).forEach(function (c) {
      var i = cols.indexOf(c);
      if (i >= 0) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@');
    });
  });
}

/* ---------- قراءة وكتابة ---------- */
function sheet_(tab) {
  if (!Object.prototype.hasOwnProperty.call(TABS, tab)) throw new Error('تبويب غير معروف: ' + tab);
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(tab);
  if (!sh) throw new Error('التبويب ' + tab + ' مش موجود. شغّل setup أو افتح التطبيق وزامن.');
  return sh;
}

/** قيمة الخلية للتطبيق: التاريخ يتحول لنص، والباقي زي ما هو. */
function read_(v) {
  if (v instanceof Date) return v.toISOString();
  return v;
}

/* العلامة ' بتخلي الشيت يعامل النص كنص: الأرقام اللي شكلها نص (00123) تفضل زي ما هي ومفيش معادلة تتنفذ */
function write_(v) {
  if (v === undefined || v === null || v === '') return '';
  return typeof v === 'string' ? "'" + v : v;
}

function readTab_(tab) {
  var sh = sheet_(tab);
  var last = sh.getLastRow();
  if (last < 1) return [];
  var width = Math.max(sh.getLastColumn(), TABS[tab].length);
  return sh.getRange(1, 1, last, width).getValues().map(function (r) { return r.map(read_); });
}

function updateRows_(tab, updates) {
  var sh = sheet_(tab);
  var width = TABS[tab].length;
  var list = updates.map(function (u) {
    var row = Math.floor(Number(u.row));
    if (!(row >= 2)) throw new Error('رقم صف غير صحيح');   // الصف 1 للعناوين
    return { row: row, values: padTo_(u.values, width) };
  }).sort(function (a, b) { return a.row - b.row; });
  // صفوف متتالية بتتكتب مرة واحدة
  var i = 0;
  while (i < list.length) {
    var j = i;
    while (j + 1 < list.length && list[j + 1].row === list[j].row + 1) j++;
    var block = list.slice(i, j + 1).map(function (x) { return x.values.map(write_); });
    sh.getRange(list[i].row, 1, block.length, width).setValues(block);
    i = j + 1;
  }
}

function appendRows_(tab, rows) {
  if (!rows.length) return;
  var sh = sheet_(tab);
  var width = TABS[tab].length;
  var block = rows.map(function (r) { return padTo_(r, width).map(write_); });
  sh.getRange(sh.getLastRow() + 1, 1, block.length, width).setValues(block);
}

function padTo_(values, width) {
  if (!Array.isArray(values)) throw new Error('صف غير صحيح');
  var out = values.slice(0, width);
  while (out.length < width) out.push('');
  return out;
}

/* ---------- API ---------- */
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function doGet() { return json_({ ok: true, app: 'saintsapp', api: API_VERSION }); }   // مفيش بيانات من غير كود الدخول

function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    var req = JSON.parse(e.postData.contents);
    if (req.action === 'login') return json_(login_(req));
    if (!tokenValid_(req.token)) return json_({ ok: false, code: 'AUTH', error: 'انتهت الجلسة، سجّل دخول تاني' });
    lock.waitLock(25000);
    locked = true;
    switch (req.action) {
      case 'ping':
        return json_({ ok: true, api: API_VERSION, mustChange: mustChange_() });
      case 'password.change':
        return json_(changePassword_(req));
      case 'ensure':
        ensureTabs_();
        return json_({ ok: true });
      case 'read': {
        var tabs = Array.isArray(req.tabs) ? req.tabs : Object.keys(TABS);
        var rows = {};
        tabs.forEach(function (t) { rows[t] = readTab_(t); });
        return json_({ ok: true, rows: rows });
      }
      case 'update': {
        var byTab = {};
        (req.updates || []).forEach(function (u) { (byTab[u.tab] = byTab[u.tab] || []).push(u); });
        Object.keys(byTab).forEach(function (t) { updateRows_(t, byTab[t]); });
        SpreadsheetApp.flush();
        return json_({ ok: true });
      }
      case 'append':
        appendRows_(req.tab, req.rows || []);
        SpreadsheetApp.flush();
        return json_({ ok: true });
      default:
        return json_({ ok: false, error: 'طلب غير معروف' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    if (locked) lock.releaseLock();
  }
}

/* ======================================================================================================
 * التذكيرات اليومية: بتتبعت بالإيميل (Gmail بيعمل إشعار على التليفون) وبـ ntfy لو كتبت NTFY_TOPIC.
 * نفس منطق js/reminders.js (todayDigest) وفيه اختبار تطابق بينهم.
 * ====================================================================================================== */
var COPTIC_MONTHS = ['توت', 'بابه', 'هاتور', 'كيهك', 'طوبة', 'أمشير', 'برمهات', 'برمودة', 'بشنس', 'بؤونة', 'أبيب', 'مسرى', 'النسيء'];
var COLOR_AR = { burgundy: 'نبيتي', white: 'أبيض' };

function rdFromYMD_(y, m, d) { return Math.floor(Date.UTC(y, m - 1, d) / 86400000) + 719163; }
function copticToRd_(y, m, d) { return 103605 - 1 + 365 * (y - 1) + Math.floor(y / 4) + 30 * (m - 1) + d; }
function rdToCoptic_(rd) {
  var year = Math.floor((4 * (rd - 103605) + 1463) / 1461);
  var month = Math.floor((rd - copticToRd_(year, 1, 1)) / 30) + 1;
  return { year: year, month: month, day: rd + 1 - copticToRd_(year, month, 1) };
}
function ymdFromRd_(rd) {
  var u = new Date((rd - 719163) * 86400000);
  return { y: u.getUTCFullYear(), m: u.getUTCMonth() + 1, d: u.getUTCDate() };
}

function table_(tab) {
  var v = readTab_(tab);
  if (!v.length) return [];
  var head = v[0];
  return v.slice(1).map(function (r) {
    var o = {};
    head.forEach(function (k, i) { o[k] = r[i] === undefined ? '' : r[i]; });
    return o;
  }).filter(function (o) { return (o.id || o.key) && !o.deleted; });
}

function leadDays_(s) {
  var seen = {}, out = [];
  String(s).split(',').forEach(function (x) {
    var n = parseInt(String(x).trim(), 10);
    if (!isNaN(n) && n >= 0 && n <= 60 && !seen[n]) { seen[n] = true; out.push(n); }
  });
  return out.sort(function (a, b) { return b - a; });
}

function leadTitle_(lead, n) {
  var what = n > 1 ? 'أعياد' : 'عيد';
  if (lead === 0) return 'اليوم ' + what;
  if (lead === 1) return 'غدًا ' + what;
  return 'بعد ' + lead + ' ' + (lead <= 10 ? 'أيام' : 'يومًا') + ': ' + what;
}

/**
 * التذكير بتاع النهارده، أو null لو مفيش حاجة.
 * data = {saints, feasts, reservations, shopping, settings} (صفوف كائنات) و todayRd رقم اليوم (RD).
 */
function buildDigest_(data, todayRd) {
  var saints = {};
  data.saints.forEach(function (s) { saints[s.id] = s; });
  var lead = leadDays_(data.settings.feast_lead_days || '7,1');
  var queue = {};
  data.reservations.forEach(function (r) { if (r.status === 'waiting') queue[r.saint_id] = (queue[r.saint_id] || 0) + Number(r.qty || 0); });
  var feasts = data.feasts.filter(function (f) { return saints[f.saint_id]; });
  var maxLead = Math.max.apply(null, [0].concat(lead));
  var groups = {};
  for (var i = 0; i <= maxLead; i++) {
    if (lead.indexOf(i) < 0) continue;
    var rd = todayRd + i, ymd = ymdFromRd_(rd), c = rdToCoptic_(rd);
    var list = [];
    feasts.forEach(function (f) { if (f.calendar === 'coptic' && Number(f.month) === c.month && Number(f.day) === c.day) list.push(f); });
    feasts.forEach(function (f) { if (f.calendar !== 'coptic' && Number(f.month) === ymd.m && Number(f.day) === ymd.d) list.push(f); });
    if (list.length) groups[i] = list;
  }
  var parts = [];
  Object.keys(groups).map(Number).sort(function (a, b) { return a - b; }).forEach(function (days) {
    var lines = groups[days].map(function (f) {
      var s = saints[f.saint_id];
      return s.name + (f.label ? ' (' + f.label + ')' : '') + '\nالحجوزات: ' + (queue[s.id] || 0) +
        ' · الخارجي: ' + Number(s.ext_burgundy || 0) + ' نبيتي، ' + Number(s.ext_white || 0) + ' أبيض';
    });
    parts.push({ title: leadTitle_(days, groups[days].length), body: lines.join('\n') });
  });
  var shopping = data.shopping.filter(function (q) { return !q.resolved; })
    .sort(function (a, b) { return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0; });
  if (shopping.length && todayRd % 3 === 0) {
    parts.push({
      title: 'قائمة الشراء',
      body: shopping.map(function (q) {
        if (q.kind === 'saint_external') return (saints[q.saint_id] ? saints[q.saint_id].name : 'قديس') + ' (خارجي)';
        return 'داخلي ' + COLOR_AR[String(q.kind).replace('internal_', '')];
      }).join('، ')
    });
  }
  if (!parts.length) return null;
  return {
    title: parts.length === 1 ? parts[0].title : 'تذكيرات الكنيسة',
    body: parts.map(function (p) { return parts.length === 1 ? p.body : p.title + '\n' + p.body; }).join('\n\n')
  };
}

function loadData_() {
  var settings = {};
  table_('settings').forEach(function (r) { settings[r.key] = r.value; });
  return { saints: table_('saints'), feasts: table_('feasts'), reservations: table_('reservations'), shopping: table_('shopping_list'), settings: settings };
}

function todayRd_() {
  var p = Utilities.formatDate(new Date(), CAIRO, 'yyyy-MM-dd').split('-');
  return rdFromYMD_(Number(p[0]), Number(p[1]), Number(p[2]));
}

/** بيتشغل كل يوم بالـ trigger. */
function dailyReminders() {
  var digest = buildDigest_(loadData_(), todayRd_());
  if (!digest) return;
  sendDigest_(digest);
}

/** تجربة من غير إرسال: بيطبع في Execution log. */
function previewReminders() {
  var d = buildDigest_(loadData_(), todayRd_());
  Logger.log(d ? d.title + '\n' + d.body : 'مفيش تذكيرات النهارده.');
}

/** يبعت رسالة تجريبية للإيميل (و ntfy لو متفعّل) عشان تتأكد إن كله شغال. */
function sendTestReminder() {
  sendDigest_({ title: 'تجربة التذكيرات', body: 'لو وصلتك الرسالة دي يبقى التذكيرات شغالة ✓' });
}

function sendDigest_(d) {
  var to = (REMINDER_EMAILS || Session.getEffectiveUser().getEmail()).split(',').map(function (x) { return x.trim(); }).filter(String).join(',');
  if (to) MailApp.sendEmail(to, d.title, d.body);
  if (NTFY_TOPIC) {
    var title = '=?UTF-8?B?' + Utilities.base64Encode(Utilities.newBlob(d.title).getBytes()) + '?=';
    UrlFetchApp.fetch('https://ntfy.sh/' + encodeURIComponent(NTFY_TOPIC), { method: 'post', payload: d.body, headers: { Title: title, Tags: 'church' }, muteHttpExceptions: true });
  }
}
