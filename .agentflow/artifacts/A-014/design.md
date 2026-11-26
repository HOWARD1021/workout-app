# A-014 Google 登入遷移至 Workers.dev

## 原始需求與授權

- 擁有者回報 `https://louvrerobbery.uk/analytics` 無法使用，並確認 Google 登入失敗。
- 擁有者決定廢棄 `louvrerobbery.uk`。
- 授權範圍：讓同一個 `workout-app` Worker 透過 `https://workout-app.ms04626730.workers.dev` 提供可用的 Google 登入，並同步更新受影響的正式網址指引。
- 不變更 D1 資料、會員方案或應用功能；不處理已過期的網域續約。
- 舊網域的瀏覽器 `localStorage` 不會跨 origin 搬移，未同步的訓練草稿需視為可能遺失。

## Invariants

- INV-1：Google OAuth 的授權與 callback 必須落在 `https://workout-app.ms04626730.workers.dev`，不得依賴已停用的 `louvrerobbery.uk`。
- INV-2：登入變更不得更換 Worker 或 D1 database，且 D1 內的帳號與訓練資料必須保留；舊 origin 的瀏覽器 `localStorage` 不在保證範圍。
- INV-3：未登入的受保護 API 仍須回應 `401`；未登入的 `/analytics` 仍須導回首頁。
- INV-4：專案內現行正式網址指引不得再把 `louvrerobbery.uk` 描述成可用或唯一正式網址。
- INV-5：不得在版本控制、命令輸出或文件中暴露 Cloudflare 或 Google secrets。
- INV-6：廢棄舊 origin 後，舊網域簽發的 session 不得繼續有效。

## Acceptance criteria

- AC-1：`POST /api/auth/sign-in/social` 產生的 Google `redirect_uri` 為 `https://workout-app.ms04626730.workers.dev/api/auth/callback/google`。
- AC-2：Google OAuth 請求不再出現 `redirect_uri_mismatch`，且可進入 Google 帳號流程。
- AC-3：在可用的已登入瀏覽器完成 Google 流程後，`https://workout-app.ms04626730.workers.dev/analytics` 能顯示受保護頁面，而非 `/`。
- AC-4：`https://workout-app.ms04626730.workers.dev/api/health` 回傳 `200` 與 `status: ok`。
- AC-5：`AGENTS.md`、`README.md`、`DEPLOYMENT.md`、`LOCAL_DEV.md` 與 `.agent/deploy.md` 的現行正式網址及部署方式不得與 Workers.dev 架構衝突。
- AC-6：帶有失效 session cookie 的 `/analytics` 不得無限停在載入畫面，而是回到首頁。

## Validation

- 以未帶 cookie 的 HTTP 請求檢查登入 endpoint 的 `redirect_uri` 與 health。
- 以 Google OAuth URL 的實際回應檢查 redirect URI 是否已被接受。
- 若瀏覽器控制可用，完成 Google 登入後檢查 `/analytics` 與 session endpoint。
- 以 `src/__tests__/training-review.test.tsx` 驗證 401 或 `AUTH_REQUIRED` 會導回首頁。
- 搜尋版本控制中的現行網址字串，確認只剩歷史紀錄或其他無關引用。
- 執行 `npm run typecheck`；文件與環境設定變更不要求重建 Worker，除非程式碼有變更。

## Failure and recovery

- 若 Workers.dev redirect URI 尚未在 Google OAuth client 中登記，保留 Worker 與 D1 不動，只在 Google Cloud OAuth client 加入 callback；不得建立第二個 client，除非擁有者另行授權。
- 舊 origin 的 session 透過輪替 `BETTER_AUTH_SECRET` 失效；使用者需在 Workers.dev 重新登入。D1 資料不變。
- 若 Cloudflare secret 更新後登入仍失敗，先確認 endpoint 回傳的 callback，再檢查 Google 回傳內容；不得任意輪替 Google client secrets。
- 若 Workers.dev 發生平台限制，回報具體 HTTP/OAuth 錯誤，不把已過期網域當成回復方案。

## Minimality check

- 優先只更新 `BETTER_AUTH_URL` secret。
- 正式 origin 變更時，同時輪替 `BETTER_AUTH_SECRET`，讓舊 origin 簽發的 session 失效。
- 只有 Google OAuth client 尚未允許 Workers.dev callback 時，才修改該 client 的 redirect URI。
- 文件只替換受影響的現行網址指引；不改無關 README 範本內容或歷史 devlog。
