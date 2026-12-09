/**
 * 走讀魚鄉・閱讀闖關紀錄（石門國小）
 * 前端：https://cagoooo.github.io/PaperWorld/ 每次作答、每關結束都 POST 一筆 JSON 過來。
 * 只收資料、不對外回傳任何學生資料。年級 0＝測試，寫到「測試-」開頭的分頁。
 */
var SHEETS = {
  '活動紀錄': ['時間', '作答序號', '年級', '班級', '座號', '姓名', '年段', '事件', '題組', '題組名稱', '裝置寬度'],
  '作答明細': ['時間', '作答序號', '年級', '班級', '座號', '姓名', '年段', '題組', '題號', '閱讀層次', '題目', '選擇的答案', '結果', '答錯(1/0)', '第幾次嘗試', '當時提示層級', '本題累計秒數', '回去讀文章次數', '去紙雕世界次數', '沒讀就猜(1/0)'],
  '題組紀錄': ['時間', '作答序號', '年級', '班級', '座號', '姓名', '年段', '題組', '題組名稱', '題數', '先讀文章秒數', '整關秒數', '第一次就答對', '總嘗試次數', '提示次數', '回去找證據次數', '去紙雕世界次數', '沒讀就猜次數', '離開畫面次數', '當時已蓋章數'],
  '完成名單': ['時間', '作答序號', '年級', '班級', '座號', '姓名', '年段', '證書編號', '總秒數', '先讀文章秒數', '第一次就答對', '題數', '第一次答對率', '回去找證據次數', '總嘗試次數', '提示次數', '已蓋章數'],
  '學生心得': ['時間', '作答序號', '年級', '班級', '座號', '姓名', '年段', '推薦景點', '推薦原因'],
  '學生進度': ['年級', '班級', '座號', '姓名', '印章數', '完成關數', '最後更新', '進度資料（程式用，請勿修改）']
};
var OVERVIEW = {
  '學生總覽': "=QUERY('題組紀錄'!A:S,\"select C,D,E,F,G,count(H),sum(J),sum(M),sum(N),sum(O),sum(P),sum(K),sum(L),sum(R),sum(S) where C is not null group by C,D,E,F,G order by C,D,E label count(H) '完成關數', sum(J) '題數', sum(M) '第一次就答對', sum(N) '總嘗試次數', sum(O) '提示次數', sum(P) '回去找證據', sum(K) '先讀文章秒數', sum(L) '總秒數', sum(R) '沒讀就猜', sum(S) '離開畫面'\",1)",
  '各題統計': "=QUERY('作答明細'!A:T,\"select G,H,I,J,K,count(O),sum(N),avg(Q),sum(T) where H is not null group by G,H,I,J,K order by G,H,I label count(O) '作答次數', sum(N) '答錯次數', avg(Q) '平均秒數', sum(T) '沒讀就猜次數'\",1)"
};

// 班級儀表板：B1 選年級、D1 選班級，列出該班每位學生的闖關過程與提醒
var DASH_HEAD = ['年級', '班級', '座號', '姓名', '年段', '完成關數', '題數', '第一次就答對', '總嘗試次數', '提示次數', '回去找證據', '先讀文章秒數', '總秒數', '沒讀就猜', '離開畫面'];
function dashboard_(ss) {
  var sh = ss.getSheetByName('班級儀表板');
  if (!sh) {
    sh = ss.insertSheet('班級儀表板', 0);
    sh.getRange('A1:F1').setValues([['年級 ➜', 3, '班級 ➜', 1, '老師提醒', '改 B1、D1 就會換班；⚠️ 沒讀就猜偏多＝請陪他慢慢讀，🌟＝很會找證據，⏳＝還沒做完三關']]);
    sh.getRange('B1').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['1', '2', '3', '4', '5', '6']).build());
    sh.getRange('D1').setDataValidation(SpreadsheetApp.newDataValidation().requireNumberBetween(1, 30).build());
    sh.getRange('A1:F1').setFontWeight('bold'); sh.getRange('B1:D1').setBackground('#fff6dc');
    sh.setFrozenRows(3);
  }
  sh.getRange('A3').setFormula("=IFERROR(QUERY('學生總覽'!A:O,\"select * where A=\"&B1&\" and B=\"&D1&\" order by C\",1),\"這個班還沒有人完成任何一關\")");
  sh.getRange('P3').setFormula('=ARRAYFORMULA(IF(ROW(A3:A)=3,"狀態提醒",IF(A3:A="","",IF(N3:N>=3,"⚠️ 沒讀就猜偏多",IF(K3:K>=3,"🌟 很會找證據","")) & IF(F3:F<3," ⏳ 還沒做完三關",""))))');
  var rules = [['⚠️', '#fde2dd'], ['🌟', '#e6f4df']].map(function (x) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextContains(x[0]).setBackground(x[1]).setRanges([sh.getRange('P4:P')]).build();
  });
  sh.setConditionalFormatRules(rules);
  sh.getRange('R1').setValue(DASH_VER).setFontColor('#ffffff');
}
var DASH_VER = 'v3';
function needSetup_(ss) {
  var d = ss.getSheetByName('班級儀表板');
  return !ss.getSheetByName('學生心得') || !d || d.getRange('R1').getValue() !== DASH_VER;
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Asia/Taipei');
  Object.keys(SHEETS).forEach(function (name) {
    [name, '測試-' + name].forEach(function (n) { sheet_(ss, n, SHEETS[name]); });
  });
  Object.keys(OVERVIEW).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getRange('A1').getFormula() !== OVERVIEW[name]) sh.getRange('A1').setFormula(OVERVIEW[name]);
    sh.setFrozenRows(1);
  });
  dashboard_(ss);
  var first = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
  return 'ok';
}

function sheet_(ss, name, head) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var cur = sh.getRange(1, 1, 1, head.length).getValues()[0].join('|');
  if (cur !== head.join('|')) sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#f1e6cf');
  sh.setFrozenRows(1);
  return sh;
}

function clean_(v, max) {
  var s = String(v == null ? '' : v).slice(0, max || 80);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}
function num_(v) { var n = Number(v); return isFinite(n) ? n : ''; }

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var types = { start: 1, group_start: 1, answer: 1, group_done: 1, finish: 1, reflect: 1, sync: 1, pull: 1 };
    if (!types[d.type]) return out_({ ok: false, error: 'type' });
    var grade = num_(d.grade), test = grade === 0 ? '測試-' : '';
    // 換一台 iPad：用「班級座號＋姓名」把自己的印章和闖關進度拿回來（只回進度，不回其他人的資料）
    if (d.type === 'pull') {
      var ps = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(test + '學生進度');
      var hit = ps ? findStudent_(ps, d) : 0;
      return out_({ ok: true, data: hit ? JSON.parse(ps.getRange(hit, 8).getValue() || '{}') : null });
    }
    // 全班同時送出時要排隊寫入；等不到就回 busy，前端會稍後重送（不能假裝成功）
    var lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) return out_({ ok: false, error: 'busy' });
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      if (needSetup_(ss) || !ss.getSheetByName(test + '學生心得')) setup();
      var who = [new Date(), clean_(d.sid, 20), grade, num_(d.cls), num_(d.seat), clean_(d.name, 12), clean_(d.band, 8)];
      if (d.type === 'start' || d.type === 'group_start') {
        ss.getSheetByName(test + '活動紀錄').appendRow(who.concat([d.type === 'start' ? '登入開始' : '進入題組', clean_(d.group, 6), clean_(d.groupTitle, 20), num_(d.w)]));
      } else if (d.type === 'answer') {
        ss.getSheetByName(test + '作答明細').appendRow(who.concat([clean_(d.group, 6), num_(d.qno), clean_(d.level, 10), clean_(d.question, 80), clean_(d.pick, 60), d.correct ? '✅' : '❌', d.correct ? 0 : 1, num_(d.attempt), num_(d.hintLevel), num_(d.sec), num_(d.lookbacks), num_(d.visits), d.quick ? 1 : 0]));
      } else if (d.type === 'group_done') {
        ss.getSheetByName(test + '題組紀錄').appendRow(who.concat([clean_(d.group, 6), clean_(d.groupTitle, 20), num_(d.questions), num_(d.readSec), num_(d.totalSec), num_(d.firstTry), num_(d.attempts), num_(d.hints), num_(d.lookbacks), num_(d.visits), num_(d.quick), num_(d.leaves), num_(d.stamps)]));
      } else if (d.type === 'finish') {
        var rate = d.questions ? Math.round(num_(d.firstTry) / num_(d.questions) * 100) + '%' : '';
        ss.getSheetByName(test + '完成名單').appendRow(who.concat([clean_(d.certNo, 20), num_(d.totalSec), num_(d.readSec), num_(d.firstTry), num_(d.questions), rate, num_(d.lookbacks), num_(d.attempts), num_(d.hints), num_(d.stamps)]));
      } else if (d.type === 'sync') {
        var raw = String(d.data || ''); if (raw.length > 20000) throw new Error('too big');
        var pd = JSON.parse(raw), sh = ss.getSheetByName(test + '學生進度');
        var groups = 0; Object.keys(pd.done || {}).forEach(function (b) { groups += Object.keys(pd.done[b] || {}).filter(function (k) { return /^[LMH]\d$/.test(k); }).length; });
        var row = [grade, num_(d.cls), num_(d.seat), clean_(d.name, 12), Object.keys(pd.stamps || {}).length, groups, new Date(), JSON.stringify(pd)];
        var at = findStudent_(sh, d);
        if (at) sh.getRange(at, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
      } else if (d.type === 'reflect') {
        ss.getSheetByName(test + '學生心得').appendRow(who.concat([clean_(d.spot, 20), clean_(d.text, 200)]));
      }
    } finally { lock.releaseLock(); }
    return out_({ ok: true });
  } catch (err) {
    return out_({ ok: false, error: String(err).slice(0, 120) });
  }
}

// 證書 QR code 核對：只回年段、日期與遮罩過的姓名（王O明），不回其他資料
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action === 'verify') {
    var no = String(p.no || '');
    if (!/^PW-[LMH]-[0-9A-Z]{4,10}$/.test(no)) return out_({ valid: false });
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var names = ['完成名單', '測試-完成名單'];
    for (var k = 0; k < names.length; k++) {
      var sh = ss.getSheetByName(names[k]); if (!sh || sh.getLastRow() < 2) continue;
      var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues();
      for (var i = rows.length - 1; i >= 0; i--) {
        if (rows[i][7] === no) return out_({ valid: true, band: rows[i][6], date: Utilities.formatDate(new Date(rows[i][0]), 'Asia/Taipei', 'yyyy/MM/dd'), name: mask_(rows[i][5]) });
      }
    }
    return out_({ valid: false });
  }
  return out_({ ok: true, app: '走讀魚鄉閱讀闖關紀錄' });
}
function findStudent_(sh, d) {
  var n = sh.getLastRow(); if (n < 2) return 0;
  var v = sh.getRange(2, 1, n - 1, 4).getValues(), name = clean_(d.name, 12).replace(/^'/, '');
  for (var i = 0; i < v.length; i++) {
    if (num_(v[i][0]) === num_(d.grade) && num_(v[i][1]) === num_(d.cls) && num_(v[i][2]) === num_(d.seat) && String(v[i][3]) === name) return i + 2;
  }
  return 0;
}
function mask_(n) {
  var s = String(n || '');
  if (s.length <= 1) return s + 'O';
  if (s.length === 2) return s[0] + 'O';
  return s[0] + new Array(s.length - 1).join('O') + s[s.length - 1];
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// 學生進度裡有、但因為同時送出而沒寫進「題組紀錄／完成名單」的過關紀錄，從進度資料補登（作答序號標「補登」）
var GROUP_INFO = { L1: [3, '我們的學校和活魚街'], L2: [3, '十一份和客家文化館'], L3: [3, '社區散步去'], M1: [3, '石門大壩與電廠'], M2: [3, '楓香步道和槭林公園'], M3: [4, '三坑老街的生活智慧'], H1: [4, '水從哪裡來到哪裡去'], H2: [4, '石門水庫裡的魚'], H3: [4, '綠光清水坑紀行'] };
function backfillFromProgress_(dry) {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(30000)) return { ok: false, error: 'busy' };
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet(), BAND = { low: '低年段', mid: '中年段', high: '高年段' };
    var prog = ss.getSheetByName('學生進度'), grp = ss.getSheetByName('題組紀錄'), fin = ss.getSheetByName('完成名單');
    var nm = function (x) { return String(x).replace(/^'/, '').trim(); };
    var key = function (r) { return [r[2], r[3], r[4], nm(r[5]), r[6]].join('|'); };
    var gHave = {}, fHave = {};
    if (grp.getLastRow() > 1) grp.getRange(2, 1, grp.getLastRow() - 1, 8).getValues().forEach(function (r) { gHave[key(r) + '|' + r[7]] = 1; });
    if (fin.getLastRow() > 1) fin.getRange(2, 1, fin.getLastRow() - 1, 7).getValues().forEach(function (r) { fHave[key(r)] = 1; });
    var gAdd = [], fAdd = [];
    if (prog.getLastRow() > 1) prog.getRange(2, 1, prog.getLastRow() - 1, 8).getValues().forEach(function (r) {
      var pd; try { pd = JSON.parse(r[7] || '{}'); } catch (err) { return; }
      var stamps = Object.keys(pd.stamps || {}).length;
      Object.keys(pd.done || {}).forEach(function (b) {
        var d = pd.done[b] || {}, band = BAND[b]; if (!band) return;
        var who = [r[6], '補登', r[0], r[1], r[2], r[3], band], k = key(who);
        var att = 0, hin = 0;
        Object.keys(d).forEach(function (g) {
          if (!/^[LMH]\d$/.test(g)) return;
          var x = d[g] || {}; att += num_(x.attempts); hin += num_(x.hints);
          if (gHave[k + '|' + g]) return;
          var info = GROUP_INFO[g] || [0, ''];
          gAdd.push(who.concat([g, info[1], info[0], num_(x.readSec), num_(x.totalSec), num_(x.firstTry), num_(x.attempts), num_(x.hints), num_(x.lookbacks), num_(x.visits), num_(x.quick), num_(x.leaves), stamps]));
        });
        var f = d.finished;
        if (f && !fHave[k]) {
          var rate = f.qn ? Math.round(num_(f.firstTry) / num_(f.qn) * 100) + '%' : '';
          fAdd.push([f.date ? new Date(f.date) : r[6]].concat(who.slice(1)).concat([clean_(f.certNo, 20), num_(f.totalSec), num_(f.readSec), num_(f.firstTry), num_(f.qn), rate, num_(f.lookbacks), att, hin, stamps]));
        }
      });
    });
    if (dry) return { ok: true, dry: true, groups: gAdd.length, finishes: fAdd.length, sample: gAdd.map(function (x) { return x[4] + x[6] + x[7]; }).concat(fAdd.map(function (x) { return x[4] + x[6] + '證書'; })) };
    if (gAdd.length) grp.getRange(grp.getLastRow() + 1, 1, gAdd.length, gAdd[0].length).setValues(gAdd);
    if (fAdd.length) fin.getRange(fin.getLastRow() + 1, 1, fAdd.length, fAdd[0].length).setValues(fAdd);
    return { ok: true, groups: gAdd.length, finishes: fAdd.length };
  } finally { lock.releaseLock(); }
}
