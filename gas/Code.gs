/**
 * 走讀魚鄉・閱讀闖關紀錄（石門國小）
 * 前端：https://cagoooo.github.io/PaperWorld/ 每次作答、每關結束都 POST 一筆 JSON 過來。
 * 只收資料、不對外回傳任何學生資料。年級 0＝測試，寫到「測試-」開頭的分頁。
 */
var SHEETS = {
  '活動紀錄': ['時間', '作答序號', '年級', '班級', '座號', '姓名', '年段', '事件', '題組', '題組名稱', '裝置寬度'],
  '作答明細': ['時間', '作答序號', '年級', '班級', '座號', '姓名', '年段', '題組', '題號', '閱讀層次', '題目', '選擇的答案', '結果', '答錯(1/0)', '第幾次嘗試', '當時提示層級', '本題累計秒數', '回去讀文章次數', '去紙雕世界次數', '沒讀就猜(1/0)'],
  '題組紀錄': ['時間', '作答序號', '年級', '班級', '座號', '姓名', '年段', '題組', '題組名稱', '題數', '先讀文章秒數', '整關秒數', '第一次就答對', '總嘗試次數', '提示次數', '回去找證據次數', '去紙雕世界次數', '沒讀就猜次數', '離開畫面次數'],
  '完成名單': ['時間', '作答序號', '年級', '班級', '座號', '姓名', '年段', '證書編號', '總秒數', '先讀文章秒數', '第一次就答對', '題數', '第一次答對率', '回去找證據次數', '總嘗試次數', '提示次數']
};
var OVERVIEW = {
  '學生總覽': "=QUERY('題組紀錄'!A:S,\"select C,D,E,F,G,count(H),sum(J),sum(M),sum(N),sum(O),sum(P),sum(K),sum(L),sum(R),sum(S) where C is not null group by C,D,E,F,G order by C,D,E label count(H) '完成關數', sum(J) '題數', sum(M) '第一次就答對', sum(N) '總嘗試次數', sum(O) '提示次數', sum(P) '回去找證據', sum(K) '先讀文章秒數', sum(L) '總秒數', sum(R) '沒讀就猜', sum(S) '離開畫面'\",1)",
  '各題統計': "=QUERY('作答明細'!A:T,\"select G,H,I,J,K,count(O),sum(N),avg(Q),sum(T) where H is not null group by G,H,I,J,K order by G,H,I label count(O) '作答次數', sum(N) '答錯次數', avg(Q) '平均秒數', sum(T) '沒讀就猜次數'\",1)"
};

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
  var first = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (first && ss.getSheets().length > 1 && first.getLastRow() === 0) ss.deleteSheet(first);
  return 'ok';
}

function sheet_(ss, name, head) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#f1e6cf');
    sh.setFrozenRows(1);
  }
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
    var types = { start: 1, group_start: 1, answer: 1, group_done: 1, finish: 1 };
    if (!types[d.type]) return out_({ ok: false, error: 'type' });
    var grade = num_(d.grade), test = grade === 0 ? '測試-' : '';
    var lock = LockService.getScriptLock(); lock.waitLock(10000);
    try {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      if (!ss.getSheetByName(test + '作答明細')) setup();
      var who = [new Date(), clean_(d.sid, 20), grade, num_(d.cls), num_(d.seat), clean_(d.name, 12), clean_(d.band, 8)];
      if (d.type === 'start' || d.type === 'group_start') {
        ss.getSheetByName(test + '活動紀錄').appendRow(who.concat([d.type === 'start' ? '登入開始' : '進入題組', clean_(d.group, 6), clean_(d.groupTitle, 20), num_(d.w)]));
      } else if (d.type === 'answer') {
        ss.getSheetByName(test + '作答明細').appendRow(who.concat([clean_(d.group, 6), num_(d.qno), clean_(d.level, 10), clean_(d.question, 80), clean_(d.pick, 60), d.correct ? '✅' : '❌', d.correct ? 0 : 1, num_(d.attempt), num_(d.hintLevel), num_(d.sec), num_(d.lookbacks), num_(d.visits), d.quick ? 1 : 0]));
      } else if (d.type === 'group_done') {
        ss.getSheetByName(test + '題組紀錄').appendRow(who.concat([clean_(d.group, 6), clean_(d.groupTitle, 20), num_(d.questions), num_(d.readSec), num_(d.totalSec), num_(d.firstTry), num_(d.attempts), num_(d.hints), num_(d.lookbacks), num_(d.visits), num_(d.quick), num_(d.leaves)]));
      } else if (d.type === 'finish') {
        var rate = d.questions ? Math.round(num_(d.firstTry) / num_(d.questions) * 100) + '%' : '';
        ss.getSheetByName(test + '完成名單').appendRow(who.concat([clean_(d.certNo, 20), num_(d.totalSec), num_(d.readSec), num_(d.firstTry), num_(d.questions), rate, num_(d.lookbacks), num_(d.attempts), num_(d.hints)]));
      }
    } finally { lock.releaseLock(); }
    return out_({ ok: true });
  } catch (err) {
    return out_({ ok: false, error: String(err).slice(0, 120) });
  }
}

function doGet() { return out_({ ok: true, app: '走讀魚鄉閱讀闖關紀錄' }); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
