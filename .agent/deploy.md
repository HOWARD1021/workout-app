# Deploy 指南

## 帳號資訊
- **Cloudflare Account**: Ms04626730@gmail.com
- **Account ID**: `63198f63d50664023e78af2d617cea07`
- **D1 Database**: `workout-db` (`94c0f610-8616-4105-9d25-93ffcdb13d3c`)
- **Worker Name**: `workout-app`
- **Production URL**: https://workout-app.ms04626730.workers.dev

## 重要：環境變數衝突
系統有設定 `CLOUDFLARE_API_TOKEN`，指向舊帳號 (`Howpetsprotectors@gmail.com`)。
**每次 deploy 前必須先 unset 並指定正確 Account ID**：

```bash
unset CLOUDFLARE_API_TOKEN
export CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07
```

或在每個指令前加：
```bash
unset CLOUDFLARE_API_TOKEN && CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07 npx wrangler deploy
```

## 登入方式
如果 OAuth token 過期，重新登入：
```bash
unset CLOUDFLARE_API_TOKEN
npx wrangler login
```
瀏覽器會打開 Cloudflare OAuth 頁面，用 `ms04626730@gmail.com` 登入。

## Google OAuth 正式設定

正式 auth origin 必須使用：

```text
https://workout-app.ms04626730.workers.dev
```

Cloudflare Worker secret：

```bash
unset CLOUDFLARE_API_TOKEN
printf '%s' 'https://workout-app.ms04626730.workers.dev' | \
  CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07 \
  npx wrangler secret put BETTER_AUTH_URL --name workout-app
```

Google Cloud OAuth client 的 Authorized redirect URI 必須包含：

```text
https://workout-app.ms04626730.workers.dev/api/auth/callback/google
```

變更正式 origin 時，輪替 Better Auth signing secret 以撤銷舊 origin sessions：

```bash
unset CLOUDFLARE_API_TOKEN
openssl rand -base64 48 | tr -d '\n' | \
  CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07 \
  npx wrangler secret put BETTER_AUTH_SECRET --name workout-app
```

## 部署步驟

### 1. Build + Deploy App
```bash
# 先 build OpenNext for Cloudflare
npm run build:cf

# Deploy to Workers
unset CLOUDFLARE_API_TOKEN && CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07 npx wrangler deploy
```

### 2. 執行 DB Migration（如有新 SQL）
```bash
unset CLOUDFLARE_API_TOKEN && CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07 \
  npx wrangler d1 execute workout-db --remote --file=./drizzle/<migration_file>.sql
```

### 3. 完整一鍵部署（含 build）
```bash
unset CLOUDFLARE_API_TOKEN && CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07 \
  bash -c 'npm run build:cf && npx wrangler deploy'
```

## 常用指令

### 查看 D1 資料庫列表
```bash
unset CLOUDFLARE_API_TOKEN && CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07 npx wrangler d1 list
```

### 查詢 Remote DB
```bash
unset CLOUDFLARE_API_TOKEN && CLOUDFLARE_ACCOUNT_ID=63198f63d50664023e78af2d617cea07 \
  npx wrangler d1 execute workout-db --remote --command="SELECT count(*) FROM exercises"
```

### 本地開發
```bash
npm run local
# 這會 build + 用 wrangler 在 port 8788 跑 local 版本（含 local D1）
```

### 本地 DB 重置
```bash
npm run db:local:setup
```

## SQL Migration 檔案順序
依序執行尚未套用的檔案：
1. `drizzle/migrations/0000_nosy_giant_girl.sql`
2. `drizzle/migrations/0001_supreme_the_renegades.sql`
3. `drizzle/seed.sql`
4. `drizzle/0002_seed_templates.sql`
5. `drizzle/0003_more_templates.sql`
6. `drizzle/0004_achievements.sql`
7. `drizzle/0005_friends.sql`
8. `drizzle/0006_more_exercises.sql`
9. `drizzle/0007_zoro_chest_template.sql`
10. `drizzle/0008_exercise_i18n_images.sql`
11. `drizzle/0009_fix_exercise_media_urls.sql`
12. `drizzle/0010_workout_save_events.sql`
13. `drizzle/0011_training_review_goals.sql`
14. `drizzle/0012_workout_preferences.sql`
15. `drizzle/0013_workout_logs_workout_id_index.sql`

Wrangler 的 `d1 migrations apply` 找不到此 repo 的 `drizzle/` 目錄；請用
`npx wrangler d1 execute workout-db --remote --file=<path>` 逐檔套用。

## 故障排除

### "Authentication error [code: 10000]"
原因：`CLOUDFLARE_API_TOKEN` 指向錯誤帳號。
解法：`unset CLOUDFLARE_API_TOKEN`，確保 `CLOUDFLARE_ACCOUNT_ID` 設為 `63198f63d50664023e78af2d617cea07`。

### "D1 binding references database which was not found"
原因：wrangler.toml 的 database_id 和 account 不匹配。
解法：確認用正確的 Account ID deploy。

### Build 成功但 deploy 失敗
原因：`npm run deploy` 已透過 OpenNext 部署 Cloudflare Worker，但 Cloudflare token 缺少
Workers 或 D1 權限，或 Account ID 不正確。
解法：確認使用 `ms04626730@gmail.com` 的 Account ID，再執行 `npm run deploy:cf`；
不要改用 `wrangler pages deploy .open-next`。

### React 19 "setState synchronously within an effect"
原因：React 19 strict mode 不允許在 useEffect 中同步呼叫多個 setState。
解法：用 `useState(() => initialValue)` 初始化，或用 `useReducer`。
