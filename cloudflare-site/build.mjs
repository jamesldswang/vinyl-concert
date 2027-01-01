// 把 ../public 複製成 dist/，並打開公開網站模式（site.js）。wrangler dev／deploy 會自動執行
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
fs.rmSync(at("dist"), { recursive: true, force: true });
fs.cpSync(at("../public"), at("dist"), { recursive: true });
const site = fs.readFileSync(at("dist/site.js"), "utf8"), on = site.replace("PUBLIC_SITE = false", "PUBLIC_SITE = true");
if (on === site) throw new Error("public/site.js 找不到 PUBLIC_SITE = false");
fs.writeFileSync(at("dist/site.js"), on);
fs.writeFileSync(at("dist/_headers"), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Content-Security-Policy: frame-ancestors 'none'
  Referrer-Policy: strict-origin-when-cross-origin
`);
