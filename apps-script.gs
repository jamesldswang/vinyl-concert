/** @OnlyCurrentDoc */
// ↑ 只存取這一份試算表（權限較小，Google 才不會把授權封鎖），這行不要刪
// 黑膠音樂會 — Google 試算表讀寫（Apps Script）
// 用法：在試算表選「擴充功能 → Apps Script」，左側「檔案 ＋ → 指令碼」新增一個檔案貼上這整段
// （不要蓋掉原本已有的程式；原本的程式裡不能也有 doGet／doPost），
// KEY 要和播放器 server.js 裡 SCRIPT_KEY_TC 轉回的密碼一樣，
// 再按「部署 → 新增部署作業 → 類型：網頁應用程式」，執行身分選「我」，存取權選「所有人」，
// 把產生的網址（https://script.google.com/macros/s/…/exec）填到播放器的「設定」。

const KEY = "請改成你自己的密碼";
const HEADER_MARK = "歌名";   // 有這個字的那一列是表頭，下面才是歌曲

function doGet(e) { return handle_((e && e.parameter) || {}); }
function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents); } catch (_) {}   // 在編輯器直接執行時沒有 e，就當成空的要求
  return handle_(p);
}

// 在編輯器選這個函式按「執行」，可以確認程式讀得到試算表（結果顯示在執行記錄）
function testTabs() {
  const tabs = SpreadsheetApp.getActiveSpreadsheet().getSheets().map((s) => s.getName() + "（gid " + s.getSheetId() + "）");
  Logger.log("讀到 " + tabs.length + " 個分頁：" + tabs.join("、"));
}

function handle_(p) {
  try {
    if (KEY === "請改成你自己的密碼" || p.key !== KEY) throw new Error("密碼不正確");
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (p.action === "tabs") {
      return out_({ ok: true, tabs: ss.getSheets().map((s) => ({ gid: String(s.getSheetId()), name: s.getName() })) });
    }
    const sh = ss.getSheets().find((s) => String(s.getSheetId()) === String(p.gid));
    if (!sh) throw new Error("找不到分頁 " + p.gid);
    if (p.action === "read") return out_({ ok: true, rows: sh.getDataRange().getDisplayValues() });
    if (p.action === "write") return out_(write_(sh, p.header, p.rows));
    throw new Error("不認得的動作");
  } catch (err) {
    return out_({ ok: false, error: String(err.message || err) });
  }
}

// 只改表頭以下的資料格：上面的標題、統計公式、格式、下拉選單都不動
function write_(sh, header, rows) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const values = sh.getDataRange().getDisplayValues();
    const h = values.findIndex((r) => r.some((c) => String(c).trim() === HEADER_MARK));
    if (h < 0) throw new Error("分頁裡找不到「" + HEADER_MARK + "」表頭");
    const sheetHeader = values[h].map((c) => String(c).trim());
    const headerRow = h + 1, start = headerRow + 1, n = rows.length;
    // 試算表裡每一欄，對應到播放器送來的哪一欄（播放器沒有的欄位保持原樣）
    const map = sheetHeader.map((name) => (name ? header.indexOf(name) : -1));
    const cols = map.map((m, i) => (m >= 0 ? i : -1)).filter((i) => i >= 0);
    if (!cols.length) throw new Error("欄位對不上");

    // 歌變多：在資料中間插入列，統計公式（例如 A9:A57）的範圍才會跟著擴大
    const cap = Math.max(sh.getLastRow() - headerRow, 0);
    if (n > cap) {
      if (cap >= 2) sh.insertRowsAfter(start + cap - 2, n - cap);
      else sh.insertRowsAfter(headerRow + cap, n - cap);
    }
    // 一次寫一段連續欄位（從第一個到最後一個對應的欄位）
    const c0 = cols[0], c1 = cols[cols.length - 1], width = c1 - c0 + 1;
    if (n) {
      const range = sh.getRange(start, c0 + 1, n, width);
      const old = range.getValues();
      const data = rows.map((r, i) => {
        const line = old[i].slice();
        for (let c = c0; c <= c1; c++) if (map[c] >= 0) line[c - c0] = safe_(r[map[c]]);
        return line;
      });
      range.setValues(data);
    }
    // 歌變少：清掉多出來的舊資料（只清內容，留著格式）
    if (cap > n) sh.getRange(start + n, c0 + 1, cap - n, width).clearContent();
    return { ok: true, written: n };
  } finally {
    lock.releaseLock();
  }
}

// 純數字（年份、序號）存成數字，統計公式的 MIN／MAX 才算得到；「=」「+」開頭的文字前面加 '，免得被當成公式
function safe_(v) {
  v = v == null ? "" : String(v);
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v);
  return /^[=+]/.test(v) ? "'" + v : v;
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
