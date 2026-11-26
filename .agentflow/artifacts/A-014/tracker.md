# A-014 Tracker

目標：完成 Workers.dev Google 登入遷移與現行網址文件同步。

## Tasks

- [DOING] T-1 — 將正式 auth origin 遷移至 Workers.dev 並驗證 OAuth callback

  來源：A-014「Google 登入不了」與「網址要廢棄了」。

  範圍：Cloudflare `BETTER_AUTH_URL` secret、必要的 Google OAuth client redirect URI。

  驗收：AC-1、AC-2、AC-3、AC-4、AC-6；INV-1、INV-2、INV-3、INV-5、INV-6。

  已完成：`BETTER_AUTH_URL` 已更新為 Workers.dev；舊 origin session 透過輪替
  `BETTER_AUTH_SECRET` 失效；Google `redirect_uri` 已不再指向舊網域。

  待完成：沒有可用的瀏覽器工作階段可完成真實 Google 帳號流程，因此 AC-3 尚未由
  owner 視角證明。

- [DONE] T-2 — 同步現行正式網址指引

  範圍：`AGENTS.md`、`README.md`、`DEPLOYMENT.md`、`LOCAL_DEV.md`、
  `.agent/deploy.md`、`wrangler.toml`；排除歷史紀錄。

  驗收：AC-5；INV-4。

- [DONE] T-3 — 登入邊界獨立對抗式審查與最終檢查

  範圍：T-1 的 auth origin、OAuth callback、cookie/session 行為及秘密處理。

  驗收：finding 已處置；必要檢查已重跑。

  已處理：輪替 Better Auth secret、標明舊 origin localStorage 限制、修正遠端
  migration 指令與 Pages/Workers 文件矛盾；修正失效 session cookie 讓
  `/analytics` 卡住的問題，並新增回歸測試。

  複查：最終獨立複查沒有未解決的高／中風險 finding；只剩 owner 真實 Google
  登入與瀏覽器中的 stale-cookie 行為未實測。

## Recovery

- 更新時間：2026-11-26 18:26:25 +0800
- 目前工作：T-1 等待 owner 端至端登入；T-2、T-3 已完成。
- 最後已證實：Workers.dev health 200；Google redirect URI 為 canonical callback；
  Google 帳號頁接受該 URI；舊 origin session secret 已輪替。
- 阻塞：瀏覽器控制不可用，無法代替 owner 完成 Google 帳號流程。
- 執行中的操作：無。
- 下一個安全動作：請 owner 測試 Workers.dev Google 登入並回報是否能開啟
  `/analytics`。
