// 黑膠音樂會 — Cloudflare Worker：把播放器的要求轉給 Google Apps Script
// 真正的 Apps Script 網址存在 Worker 的 Secret「SCRIPT_URL」，不會出現在程式或電腦上。
// 選用：變數 READ_ONLY 設成 1 就只能讀、不能寫回試算表。
// 密碼（KEY）由播放器送來、原樣轉給 Apps Script 檢查。

const ACTIONS = ["tabs", "read", "write"];
const MAX_BODY = 8e6;

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

export default {
  async fetch(req, env) {
    if (req.method !== "POST") return json({ ok: false, error: "只接受 POST" }, 405);
    if (!env.SCRIPT_URL) return json({ ok: false, error: "Worker 尚未設定 SCRIPT_URL" }, 500);
    const text = await req.text();
    if (text.length > MAX_BODY) return json({ ok: false, error: "資料太大" }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ ok: false, error: "資料格式不正確" }, 400); }
    if (!ACTIONS.includes(body.action)) return json({ ok: false, error: "不認得的動作" }, 400);
    if (env.READ_ONLY === "1" && body.action === "write") return json({ ok: false, error: "這個 Worker 設為唯讀，不能寫回試算表" }, 403);

    // Apps Script 的 POST 會先轉址，fetch 依規定改用 GET 取回執行結果
    let r;
    try {
      r = await fetch(env.SCRIPT_URL, {
        method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), redirect: "follow",
      });
    } catch {
      return json({ ok: false, error: "Worker 連不上 Apps Script" }, 502);
    }
    const out = await r.text();
    try { JSON.parse(out); } catch { return json({ ok: false, error: "Apps Script 沒有回傳資料，請確認 SCRIPT_URL 與部署設定（存取權要選「所有人」）" }, 502); }
    return new Response(out, { headers: { "Content-Type": "application/json; charset=utf-8" } });
  },
};
