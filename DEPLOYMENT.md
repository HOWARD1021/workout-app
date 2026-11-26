# Workout App 部署指南

前端與 API 由同一個 Cloudflare Worker 提供，帳號資料保存在 D1。更新有新資料表的功能時，先套用資料庫 migration，再部署 Worker。

## 架構
- **Frontend**: Next.js 15 + OpenNext (Cloudflare 適配)
- **Backend**: Cloudflare Workers + D1 Database
- **Hosting**: Cloudflare Workers（Worker 會透過 ASSETS binding 提供前端資產）

## 正式環境

- **正式網址**: `https://workout-app.ms04626730.workers.dev`
- **Cloudflare Worker**: `workout-app`
- **D1 Database**: `workout-db`
- **Google OAuth callback**: `https://workout-app.ms04626730.workers.dev/api/auth/callback/google`

`louvrerobbery.uk` 已停用，不得作為使用者驗收、OAuth callback 或文件中的現行正式網址。
`pages.dev` 或 Vercel 也不是這個專案的正式部署入口。

## Google OAuth

Better Auth 的正式 origin 由 Worker secret `BETTER_AUTH_URL` 決定。變更正式網址時，
必須同步更新 secret 與 Google Cloud OAuth client 的 Authorized redirect URI。

```bash
unset CLOUDFLARE_API_TOKEN
printf '%s' 'https://workout-app.ms04626730.workers.dev' | \
  CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07 \
  npx wrangler secret put BETTER_AUTH_URL --name workout-app
```

Google Cloud Console 的 Authorized redirect URI 必須包含：

```text
https://workout-app.ms04626730.workers.dev/api/auth/callback/google
```

更新 secret 後建立新登入請求，確認 Google URL 的 `redirect_uri` 指向上述 callback。
更換 origin 後，舊網域的 session cookie 不會沿用，使用者需要在 Workers.dev 重新登入；
既有 D1 帳號與訓練資料不受影響。舊網域的 `localStorage`（例如尚未同步的訓練草稿）
不會跨 origin 搬移。

變更正式 origin 時也應輪替 Better Auth signing secret，讓舊 origin 的 session 立即失效：

```bash
unset CLOUDFLARE_API_TOKEN
openssl rand -base64 48 | tr -d '\n' | \
  CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07 \
  npx wrangler secret put BETTER_AUTH_SECRET --name workout-app
```

## 部署方式

### 手動部署（推薦）
```bash
# 建置並部署 OpenNext Worker
npm run deploy:cf
```

⚠️ 注意：不要使用 `wrangler pages deploy .open-next` 部署這個專案。`.open-next` 是
Cloudflare Worker bundle，不是 Pages 靜態網站輸出；Pages 上傳會讓 `/api/*` 路由失效。
若要設定 GitHub 自動部署，請讓 CI 執行 `npm run deploy:cf`，並使用具備 Workers 與 D1
權限的 Cloudflare token。

### 部署後驗證

```bash
curl -I https://workout-app.ms04626730.workers.dev/
curl -i https://workout-app.ms04626730.workers.dev/api/health
curl -i https://workout-app.ms04626730.workers.dev/api/goals/review
```

`/api/goals/review` 是受保護 API；未登入時應回 `401`，不應回 `500`。

## 重要檔案
- `wrangler.toml` - Cloudflare Worker 與 D1 配置
- `open-next.config.ts` - OpenNext 配置
- `.open-next/` - 建置輸出目錄（不要 commit）

## 資料庫

新增功能的 D1 migration 需在 Worker 部署前套用：

```bash
npx wrangler d1 execute workout-db --remote --file=./drizzle/0010_workout_save_events.sql
npx wrangler d1 execute workout-db --remote --file=./drizzle/0011_training_review_goals.sql
npx wrangler d1 execute workout-db --remote --file=./drizzle/0012_workout_preferences.sql
npx wrangler d1 execute workout-db --remote --file=./drizzle/0013_workout_logs_workout_id_index.sql
```

正式環境請設定 `WORKOUT_APP_VERSION`（建議使用 commit SHA）與
`WORKOUT_MAINTAINER_USER_IDS`（逗號分隔的 Better Auth user ID 或 email），
以啟用版本追蹤與維護者診斷查詢。

診斷資料保留 30 天；可由受控的部署/維運排程執行：

```bash
npm run db:purge-save-events
```

### 帳號訓練預設

`0012_workout_preferences.sql` 建立 `workout_preferences`；`user_id` 是 Better Auth `user.id` 的主鍵及外鍵，每帳號只有一列。`preferences` 保存 JSON，例如：

```json
{"defaultRestSeconds":90,"defaultTemplateId":null}
```

休息秒數只接受 `30`、`60`、`90`、`120`、`180`；模板只接受本人或可用公開模板，`null` 代表空白預設。驗證後的 `GET /api/workout-preferences` 讀取帳號設定，`PUT` 全量儲存這兩個欄位；伺服器只採用登入帳號 ID，無登入回 `401`，非法資料回 `400`。

既有本機資料庫可單獨套用：

```bash
npx wrangler d1 execute workout-db --local --file=./drizzle/0012_workout_preferences.sql
```

全新本機資料庫使用下面的 `npm run db:local:setup`，已包含此 migration。正式環境命令僅供有部署權限的維護者在部署前執行；本任務不執行遠端 migration 或部署。設定資料獨立於 session／cookie，登出不會刪除；刪除帳號會串聯刪除此列。

### 本地開發
```bash
# 初始化本地 D1
npm run db:local:setup

# 如果需要 seed templates
wrangler d1 execute workout-db --local --file=./drizzle/0002_seed_templates.sql
```

### 遠端資料庫
```bash
# 這個 repo 的 migration 放在 drizzle/，不是 Wrangler 預設的 migrations/。
# 依序執行尚未套用的檔案：
npx wrangler d1 execute workout-db --remote --file=./drizzle/0012_workout_preferences.sql
npx wrangler d1 execute workout-db --remote --file=./drizzle/0013_workout_logs_workout_id_index.sql

# 執行 seed
npx wrangler d1 execute workout-db --remote --file=./drizzle/seed.sql
```

## 常見問題

### Q: 推送到 GitHub 後沒有自動部署？
A: 這個專案目前不是 Pages Git build；請在 CI 執行 `npm run deploy:cf`，並確認 Cloudflare
token 同時具備 Workers 部署與 D1 執行權限。

### Q: 本地沒有模板資料？
A: 執行 `wrangler d1 execute workout-db --local --file=./drizzle/0002_seed_templates.sql`

### Q: Exercise ID 不匹配導致外鍵錯誤？
A: 本地和遠端的 seed 可能產生不同的 ID。需要先查詢實際的 exercise ID 再手動插入 templates。
