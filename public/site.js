// 本機版是 false；公開網站（Cloudflare）由 cloudflare-site/build.mjs 改成 true
"use strict";
const PUBLIC_SITE = false;
document.documentElement.classList.toggle("public-site", PUBLIC_SITE);
