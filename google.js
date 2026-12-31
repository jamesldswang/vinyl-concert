// Google 帳號登入與音控同義字同步
// 登入用 OAuth「電腦版應用程式」流程（PKCE＋轉回 127.0.0.1）；同義字存在使用者自己 Google 雲端硬碟的應用程式專用空間
// （appDataFolder，雲端硬碟畫面上看不到，這個程式也看不到其他檔案）。
// config.json 的 google：{ clientId, clientSecret, refreshToken, email }，token 不會傳給網頁
import crypto from "node:crypto";

const SCOPE_DATA = "https://www.googleapis.com/auth/drive.appdata";
const SCOPES = `openid email ${SCOPE_DATA}`;
const FILE = "synonyms.json";
// 測試用假伺服器：GOOGLE_MOCK=http://127.0.0.1:埠
const MOCK = process.env.GOOGLE_MOCK;
const URLS = {
  auth: MOCK ? `${MOCK}/auth` : "https://accounts.google.com/o/oauth2/v2/auth",
  token: MOCK ? `${MOCK}/token` : "https://oauth2.googleapis.com/token",
  revoke: MOCK ? `${MOCK}/revoke` : "https://oauth2.googleapis.com/revoke",
  api: MOCK || "https://www.googleapis.com",
};
const err = (code) => Object.assign(new Error(code), { code });

// ---------- 合併 ----------
// 資料：{ 指令 id: { zh, en, t } }；t 是改動時間，只有 t 表示還原成預設。沒有 t 的是登入功能之前存的舊資料
const list = (v) => (Array.isArray(v) ? v.filter((w) => typeof w === "string" && w.trim()).slice(0, 200).map((w) => w.slice(0, 200)) : undefined);
export function cleanItems(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, v] of Object.entries(raw).slice(0, 1000)) {
    if (!/^[a-z][\w:+-]{0,60}$/i.test(id) || !v || typeof v !== "object") continue;
    const zh = list(v.zh), en = list(v.en), t = Number.isFinite(v.t) ? v.t : undefined;
    if (!(zh && en) && t === undefined) continue;
    out[id] = { ...(zh && en ? { zh, en } : {}), ...(t === undefined ? {} : { t }) };
  }
  return out;
}
// 同一個功能以後改的為準；舊資料不知道先後，兩邊的說法都留下
export function mergeItems(a, b, now = Date.now()) {
  const out = { ...a };
  for (const [id, y] of Object.entries(b)) {
    const x = out[id];
    if (!x) out[id] = y;
    else if (x.t === undefined || y.t === undefined) {
      if (x.zh && y.zh) out[id] = { zh: [...new Set([...x.zh, ...y.zh])], en: [...new Set([...x.en, ...y.en])], t: now };
      else out[id] = x.zh ? x : y;
    } else if (y.t > x.t) out[id] = y;
  }
  for (const [id, v] of Object.entries(out)) if (v.t === undefined) out[id] = { ...v, t: now };
  return out;
}
const same = (a, b) => { const s = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k].zh, o[k].en, o[k].t])); return s(a) === s(b); };

// ---------- 登入 ----------
export function createGoogle({ readConfig, writeConfig, port }) {
  const cfg = () => readConfig().google ?? {};
  const save = (patch) => { const c = readConfig(); c.google = { ...c.google, ...patch }; for (const k of Object.keys(c.google)) if (c.google[k] === undefined) delete c.google[k]; writeConfig(c); };
  const redirect = `http://127.0.0.1:${port}`;   // 和 Google 說明的格式一樣，不加路徑；回來時是 /?state=…&code=…
  let pending = null, access = null, lastError = "";

  const status = () => { const g = cfg(); return { configured: !!g.clientId, signedIn: !!g.refreshToken, email: g.refreshToken ? g.email || "" : "", error: lastError }; };

  // 收 Google Cloud 下載的憑證檔內容；只收「電腦版應用程式」
  function setClient(json) {
    const c = json?.installed;
    if (!c?.client_id || !/^[\w.-]+$/.test(c.client_id)) throw err(json?.web ? "webClient" : "badClient");
    if (c.client_id !== cfg().clientId) { access = null; save({ refreshToken: undefined, email: undefined }); }
    save({ clientId: c.client_id, clientSecret: c.client_secret || undefined });
    lastError = "";
  }
  function loginUrl() {
    const g = cfg();
    if (!g.clientId) throw err("noClient");
    const verifier = crypto.randomBytes(48).toString("base64url"), state = crypto.randomBytes(24).toString("base64url");
    pending = { verifier, state, until: Date.now() + 10 * 60e3 };
    lastError = "";
    return `${URLS.auth}?` + new URLSearchParams({
      client_id: g.clientId, redirect_uri: redirect, response_type: "code", scope: SCOPES, state, prompt: "select_account",
      code_challenge: crypto.createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
    });
  }
  async function token(params) {
    const g = cfg();
    const r = await fetch(URLS.token, {
      method: "POST", signal: AbortSignal.timeout(15000),
      body: new URLSearchParams({ client_id: g.clientId, ...(g.clientSecret ? { client_secret: g.clientSecret } : {}), ...params }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw err(d.error === "invalid_grant" ? "expired" : "tokenFail");
    access = { token: d.access_token, until: Date.now() + ((d.expires_in || 3600) - 120) * 1000 };
    return d;
  }
  const isCallback = (url) => url.pathname === "/" && url.searchParams.has("state") && (url.searchParams.has("code") || url.searchParams.has("error"));
  // 回傳 "" 表示成功，不然是錯誤代碼
  async function callback(url) {
    const p = pending, q = url.searchParams;
    try {
      if (!p || Date.now() > p.until || q.get("state") !== p.state) return "badState";   // 不是這次登入的，不動目前的狀態
      pending = null;
      if (q.get("error")) throw err("denied");
      const d = await token({ grant_type: "authorization_code", code: q.get("code"), code_verifier: p.verifier, redirect_uri: redirect });
      if (!String(d.scope || "").split(" ").includes(SCOPE_DATA)) throw err("noScope");   // 同意畫面上沒勾
      if (!d.refresh_token) throw err("tokenFail");
      const email = JSON.parse(Buffer.from(String(d.id_token).split(".")[1], "base64url").toString("utf8")).email;   // 直接從 Google 經 HTTPS 拿到，不用再驗簽章
      if (!email) throw err("tokenFail");
      save({ refreshToken: d.refresh_token, email });
      lastError = "";
    } catch (e) { if (!cfg().refreshToken) access = null; lastError = e.code && typeof e.code === "string" ? e.code : "tokenFail"; }
    return lastError;
  }
  async function logout() {
    const t = cfg().refreshToken;
    access = null; lastError = "";
    save({ refreshToken: undefined, email: undefined });
    if (t) await fetch(URLS.revoke, { method: "POST", body: new URLSearchParams({ token: t }), signal: AbortSignal.timeout(8000) }).catch(() => {});
  }

  // ---------- 雲端硬碟 ----------
  async function accessToken() {
    const t = cfg().refreshToken;
    if (!t) throw err("signedOut");
    if (access && Date.now() < access.until) return access.token;
    try { await token({ grant_type: "refresh_token", refresh_token: t }); } catch (e) {
      if (e.code === "expired") { access = null; save({ refreshToken: undefined }); lastError = "expired"; }   // 使用者撤銷、或太久沒用：要重新登入
      throw e;
    }
    return access.token;
  }
  async function drive(path, opt = {}) {
    for (let again = true; ; again = false) {
      const r = await fetch(URLS.api + path, { ...opt, headers: { ...opt.headers, Authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(15000) });
      if (r.status === 401 && again) { access = null; continue; }
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw err(/accessNotConfigured|SERVICE_DISABLED/.test(JSON.stringify(d)) ? "driveOff" : "driveFail");
      }
      return r;
    }
  }
  async function readRemote() {
    const q = new URLSearchParams({ spaces: "appDataFolder", q: `name='${FILE}'`, orderBy: "createdTime", fields: "files(id)" });
    const { files } = await (await drive(`/drive/v3/files?${q}`)).json();
    const parts = [];
    for (const f of files) parts.push(cleanItems((await (await drive(`/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`)).json()).items));
    return { files, first: parts[0] ?? {}, items: parts.reduce((a, b) => mergeItems(a, b), {}) };
  }
  // 讀回雲端的、和網頁送來的合併，有不同才寫上去。owner 是網頁上這份同義字屬於哪個帳號；換帳號時不把別人的寫進來
  let queue = Promise.resolve();
  const sync = (body) => (queue = queue.catch(() => {}).then(() => doSync(body)));
  async function doSync({ items, owner }) {
    const email = cfg().email, remote = await readRemote(), switched = !!owner && owner !== email;
    const merged = switched ? remote.items : mergeItems(remote.items, cleanItems(items));
    const text = JSON.stringify({ v: 1, items: merged }), [file, ...extra] = remote.files;
    if (cfg().email !== email) throw err("signedOut");   // 中途登出或換帳號
    if (!file) {
      if (Object.keys(merged).length) {
        const b = crypto.randomBytes(12).toString("hex");
        await drive("/upload/drive/v3/files?uploadType=multipart", {
          method: "POST", headers: { "Content-Type": `multipart/related; boundary=${b}` },
          body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: FILE, parents: ["appDataFolder"] })}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${b}--`,
        });
      }
    } else if (!same(merged, remote.first)) {
      await drive(`/upload/drive/v3/files/${encodeURIComponent(file.id)}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: text });
    }
    // 兩台電腦剛好同時第一次同步，會各建一個檔：內容已經併進第一個，多的刪掉
    for (const f of extra) await drive(`/drive/v3/files/${encodeURIComponent(f.id)}`, { method: "DELETE" });
    lastError = "";
    return { email, items: merged, switched };
  }
  return { status, setClient, loginUrl, isCallback, callback, logout, sync };
}
