# 魔法进化 2048

新版使用独立 GitHub 仓库 `hp2048-online`。GitHub Pages 提供游戏网页，Cloudflare Workers 与 D1 提供账号、存档和排行榜。

## 游戏规则

- 名称由 2–24 个英文字母或数字组成，至少包含一个字母。名称忽略大小写查重，排行榜显示注册时的写法。密码为四位数字，支持前导零。
- 游客可玩金手指版，进度存在当前浏览器。注册或登录后进入账号自己的存档，两种模式各保留一局。
- 横向或纵向移动时，两个、三个或四个相连的同级方块分别合成一个、两个或三个上一级方块。
- 金手指版保留悔棋、阿瓦达索命和呼神护卫。竞技场版停用全部技能和悔棋，浏览器即时走棋。存档时由服务端重放走法并核算棋盘，对局结束时自动核算并提交成绩。排行榜显示每人已结算的最高分，取前 30 名。同分按首次取得该成绩的时间排序。
- 题库共 42 道，首次到达 1024 时抽 3 道。选项顺序随机排列。三题中至少两次选择黑暗路线就进入黑暗分支，两条路线均无额外加分。
- 点击「存档」才保存当前进度。云存档可在另一设备登录后恢复；切换模式或退出时会提醒尚未保存的进度。竞技场版读档后可继续争取上榜，已结算的最高分会保留。

## 本地运行

使用 Node.js 24 或更高版本。在本目录执行：

```bash
node dev.mjs
```

打开 [本地首页](http://127.0.0.1:8787/)，登录或选择金手指版、竞技场版。两个游戏版本各有独立页面。本地服务自动创建 SQLite 数据库，账号和存档放在当前目录的 `.local/` 中。设置 `HP2048_PORT` 可以改用其他端口。

## 部署线上版

### GitHub

在 GitHub 上新建公开仓库 `hp2048-online`，将本项目推送到 `main`。在仓库的 **Settings → Pages → Build and deployment** 中将 Source 设置为 **GitHub Actions**。

### Cloudflare

在 Cloudflare 激活 Workers 的 `workers.dev` 子域名并创建名为 `hp2048-online` 的 D1 数据库。可以通过控制台创建，也可以执行：

```bash
npx wrangler@4 login
npx wrangler@4 d1 create hp2048-online
```

创建一个限于该账户的 Cloudflare API Token，授予 **Workers Scripts: Edit** 和 **D1: Edit**。如从 Workers 模板生成 Token，再确认已加上 D1 写权限。

### 配置 GitHub Actions

打开 **Settings → Secrets and variables → Actions**，添加下列变量和密钥。

| 类型 | 名称 | 配置值 |
| --- | --- | --- |
| Variable | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare 账户 ID |
| Variable | `D1_DATABASE_ID` | 新建 D1 的 UUID |
| Variable | `HP2048_API` | `https://hp2048-online-api.<你的子域名>.workers.dev` |
| Secret | `CLOUDFLARE_API_TOKEN` | 上一步创建的 Cloudflare API Token |
| Secret | `PIN_SECRET` | 自行生成并保存的随机值，可用 `openssl rand -hex 32` 生成 |

`PIN_SECRET` 用于校验所有玩家密码。首次设置后持续使用同一个值，替换它会导致现有密码无法校验。

在 Actions 中运行 **Deploy HP2048 Online**。工作流会应用数据库迁移、发布 Worker，并检查排行榜接口、跨域配置和登录接口，再发布游戏页面。后续推送 `main` 时会重新执行同一流程。

部署成功后，Actions 的 **Publish GitHub Pages** 步骤会给出页面地址。如果仓库建在 `l347896535-commits` 账号下，预计地址是 [新版魔法进化](https://l347896535-commits.github.io/hp2048-online/)。线上验收时注册一个测试账号，用两个设备确认存档恢复，再完成一局竞技场版检查榜单。

如果通过 Wrangler 单独部署 Worker，可将仓库变量 `DEPLOY_WORKER` 设为 `false`，并设置 `HP2048_API`。此时 GitHub Actions 会验证已部署的 Worker 再发布页面。Worker 和 D1 的后续更新通过 Wrangler 发布。
