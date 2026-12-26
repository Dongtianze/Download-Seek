# DownloadSeek — DSH 后台下载插件

[![License: MITNC-1.1](https://img.shields.io/badge/License-MITNC--1.1-red.svg)](LICENSE)

在 DeepSeek Harness 侧栏里查看后台 HTTP(S) 下载任务与实时进度，并让 agent 通过 `download_seek` 工具开始、查看和取消下载。

源码仓库：<https://github.com/Dongtianze/Download-Seek>。npm 包名：`dsh-download-seek`。运行版本：DSH `0.3.0-rc.2`。

界面与插件信息跟随 DSH 语言设置，支持简体中文、English、日本語、Español、Français、Deutsch、Русский、Português。

## 功能

- 侧栏左下角、设置按钮上方新增 **下载 / Downloads** 入口，显示进行中的任务数。
- 界面文案和插件管理页元数据支持 DSH 内置的 8 种语言；在 DSH 中切换语言后立即生效。
- 打开后显示任务文件名、状态、百分比、已下载 / 总大小、速度、剩余时间，以及未知总大小时的动态进度条。
- 新下载开始时自动打开面板；页面加载时如果已有进行中的任务也会自动打开。面板支持取消进行中的任务、清除已结束记录、关闭（按钮、点击外部或 `Esc`）。
- 任务只保存在当前 DSH Host 进程内，刷新页面或切换会话不受影响。
- Host 侧使用 Node 原生 `fetch` 流式写入磁盘，限制并发数，检测长时间无数据，并在失败、取消或卸载时清理 `.part` 临时文件。
- 提供 owner-only 的 Host HTTP API 给浏览器半边使用；路由与 `/api` 分开，走 DSH 的正常登录与来源校验。

## 安装

在 DSH 0.3.x 中从 npm 安装（验证版本为 DSH `0.3.0-rc.2`）：

```sh
dsh plugin --profile <profile> add dsh-download-seek
```

也可以使用 DSH 的插件管理界面添加 npm 包 `dsh-download-seek`。发布初期如果默认解析不到最新版本，请显式指定版本，例如 `dsh-download-seek@0.1.0`。

## 使用方式

### 在侧栏查看

点击侧栏底部设置按钮上方的 **下载**（折叠状态只显示图标和进行中数量角标）。面板固定在按钮上方，宽度最多 420px，高度最多 `min(60vh, 560px)`。

### 让 agent 下载

插件注册 `download_seek` 工具，支持四个动作：

| 动作 | 参数 | 效果 |
|---|---|---|
| `start` | `url`，可选 `filename` | 立即返回任务 id，在 Host 后台继续下载 |
| `list` | — | 返回进行中和已结束任务及当前进度 |
| `cancel` | `id` | 取消排队或正在下载的任务 |
| `clear` | — | 清除已结束的记录 |

`filename` 只能是一个文件名，不能包含路径分隔符。未指定时优先使用服务器的 `Content-Disposition` 文件名，其次使用 URL 最后一段路径。重名时自动追加 ` (1)`、` (2)` 等后缀，不覆盖已有文件。

示例提示词：

> 用 download_seek 在后台下载 https://example.com/releases/model.bin，然后在侧栏看进度。

## 配置

在 profile 的插件配置或 `cordis.patch.yml` 中修改 `download-seek` 行：

```yaml
- id: download-seek
  name: 'dsh-download-seek'
  config:
    downloadDir: 'D:\Downloads'
    maxConcurrent: 3
    historyLimit: 20
    stallTimeoutMs: 120000
```

| 字段 | 默认值 | 说明 |
|---|---|---|
| `downloadDir` | `~/Downloads/DownloadSeek` | 保存目录；支持 `~` 开头，首次下载时自动创建 |
| `maxConcurrent` | `3` | 同时下载数（1–8），其余任务排队 |
| `historyLimit` | `20` | 保留的已结束任务数量（0–100） |
| `stallTimeoutMs` | `120000` | 超过该时间未收到数据就判定停滞并失败（5 秒–1 小时） |

## 限制

- **任务不持久化。** Host 重启、插件停用/重载后，进行中的任务会终止，对应 `.part` 临时文件会被清理；下载失败或取消时也不会保留半成品。正常卸载或退出时会等待清理完成；进程被强制终止时可能残留 `*.part` 临时文件。已经完成并保存到磁盘的文件不受影响。
- **只支持 HTTP(S)。** 不支持 FTP、磁力链接、断点续传或需要浏览器登录态的下载；需要鉴权的链接请自行在 URL 中携带凭据或改用其他工具。
- **只下载，不解析内容。** 文件原样写入磁盘，不自动解压或执行。
- 每个下载都写入配置的同一目录；没有单独指定其他目录的参数。

## 从源码验证

```powershell
node --check index.js
node --check client.js
node --test test/download-manager.test.mjs test/api.test.mjs test/locale.test.mjs
```

测试覆盖：流式下载与进度、并发上限与排队、取消活动任务、文件名解析/重名处理、HTTP 错误、卸载清理，API 的权限、方法、媒体类型、JSON 与请求体大小限制，以及 8 种语言的键盘、占位符和插件元数据完整性。

## 结构

| 文件 | 作用 |
|---|---|
| `index.js` | Host 入口：`Config`、`download_seek` 工具、API 路由接入 |
| `lib/download-manager.js` | 下载队列、进度采样、文件写入和任务快照 |
| `lib/api.js` | `/download-seek/api/*` 的 owner-only 路由处理 |
| `client.js` | 浏览器半边：侧栏按钮、自动打开的面板、轮询与操作 |
| `locale/*.json` | 8 种语言下插件管理页显示的标题和说明 |
| `cordis.patch.yml` | Bundle 插入的 Host 行与默认配置 |

图标为本插件原创绘制，随项目以 MITNC-1.1 许可提供（见 `LICENSE`）。

## 许可协议

本项目采用 **MIT + No Capture License（MITNC-1.1）**，SPDX 标识符为 `LicenseRef-MITNC-1.1`，版权归 Dongtianze 所有。完整条款见 [LICENSE](LICENSE)，上游协议见 [the-shop/mitnc](https://github.com/the-shop/mitnc)。

MITNC-1.1 是 MIT 的修改版，包含针对特定 AI 实验室（Excluded Party）的使用排除与 AI 训练保留条款，因此属于 **source-available**，不是 OSI 认可的开源许可证；GitHub 等平台会将其识别为 `Other`。它并非“禁止商业使用”的许可证：除被排除的主体外，商业使用、再分发和销售仍然允许。采用本协议前建议自行阅读完整条款；如用于商业产品或需要不同的授权安排，请咨询专业法律意见。
