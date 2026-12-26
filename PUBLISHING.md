# 发布指南

本仓库（<https://github.com/Dongtianze/Download-Seek>）中的包当前使用本地开发身份 `@local/download-seek`，`private: true`，尚未发布到 npm。以下是社区发布路径和准备工作。

## 平台选择

DSH 0.3 没有第一方官方插件市场；插件页的 **发现（Discover）** 是一个可以添加多个 JSON 索引源的客户端，社区索引才是实际的分发平台。

| 平台 | 形态 | 适合 |
|---|---|---|
| **awesome-dsh-plugin / dsh-market** | 带商店前端的精选列表，同时生成 `dsh-plugin-catalog` 索引源 | 主要发布渠道。需要 GitHub 仓库并提交 PR |
| **dsh.works / awesome-dsh-plugins** | 从 GitHub `dsh-plugin` topic 和 npm 自动汇聚的注册表，另有 Discover 索引 | 作为第二个自动发现渠道，几乎零维护 |
| **DeepSeek Plugin Store** | 独立插件目录网站，通过 GitHub Issue 提交审核 | 补充曝光；GitHub 仓库仍是必需项 |
| **自建索引** | 自己托管 format 1 JSON，用户在 Discover 里添加索引 URL | 有自有域名或私域插件集时使用 |

推荐组合：**npm 发布 + awesome-dsh-plugin 的 PR + 给仓库添加 `dsh-plugin` topic**。这样既进入 dsh-market / Discover 的精选索引，也会被 dsh.works 的自动注册表发现。

参考：

- DSH 官方插件索引文档：<https://deepseek-harness.github.io/deepseek-harness/guide/plugin-market.md>
- awesome-dsh-plugin 贡献指南：<https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md>
- dsh-market：<https://github.com/dsh-market/dsh-market>
- dsh.works 自动注册表：<https://github.com/dshworks/awesome-dsh-plugins>
- DeepSeek Plugin Store：<https://github.com/Ericwong5021/deepseek-plugin-store>

## 发布前还需要准备

- 一个已登录本机的 npm 账号（`npm login`）。
- 仓库已创建并公开；awesome-dsh-plugin 要求提交时仓库至少存在 1 天。
- 建议的公开包名 `dsh-download-seek`（2026-12-15 查询时 npm 公共 registry 上未被占用），并在发布前把包身份从 `@local/download-seek` 改过去。
- `package.json` 中的 `repository` 必须与公开仓库地址一致。

## 建议的发布步骤

1. 本仓库已公开：<https://github.com/Dongtianze/Download-Seek>；提交 awesome-dsh-plugin 前确认仓库已存在至少 1 天，这是该列表的硬门槛。
2. 把仓库的 `dsh-plugin` topic 加上；描述里写清“后台 HTTP(S) 下载 + 侧栏实时进度”。
3. 修改 `package.json`：
   - `name` 改为 `dsh-download-seek`（并同步修改 `index.js`、`client.js`、`cordis.patch.yml` 中的身份）；
   - `private` 改为 `false`；
   - 确认 `repository`（URL 必须指回公开仓库）、`homepage`、`bugs` 和 `author`；
   - 版本保持首个公开版本（建议 `0.1.0`，本次发布前可再确认）。
4. `npm login` 后执行 `npm pack --dry-run` 检查 `files` 清单，再执行 `npm publish --access public`。
5. 用 `npm view dsh-download-seek@0.1.0 dist.tarball` 确认 tarball 可下载，并在干净 profile 里安装测试；社区实测新包首次发布后 tarball 可能有几分钟延迟，pnpm 也可能暂不解析发布不足 24 小时的版本，此时请显式带版本号安装。
6. 向 awesome-dsh-plugin 提交一个 PR，只新增一个 `data/plugins/<owner>__<repo>.yml` 文件：

```yaml
url: https://github.com/Dongtianze/Download-Seek
name: Dongtianze/Download-Seek
category: tools
description:
  en: Background HTTP downloads with live progress in the DSH sidebar and an agent tool to start, list, and cancel them.
  zh: 在 DSH 侧栏显示后台 HTTP 下载任务的实时进度，并提供开始、查看、取消下载的 agent 工具。
```

   icon 与截图是可选项；awesome-dsh-plugin 只接受 GitHub 托管的位图作为图标，并支持仓库根目录的 `screenshots.json` 声明截图。
7. 把仓库提交到该表单：<https://github.com/Ericwong5021/deepseek-plugin-store/issues/new?template=plugin-submission.yml>。
8. 安装自己的发布版本验证：`dsh plugin --profile <profile> add dsh-download-seek@0.1.0`，并确认 Discover 里能看到版本和 engines 兼容状态。

## 发布前检查

```powershell
node --check index.js
node --check client.js
node --test test/download-manager.test.mjs test/api.test.mjs test/locale.test.mjs
npm pack --dry-run
```

建议发布前确认：`package.json` 的 `repository` 与目标 GitHub 仓库一致，`engines.dsh` 与当前验证版本一致，locale 文件和 `icon.svg` 都在 tarball 里，README 中有安装与使用说明。许可证为自定义的 MITNC-1.1，因此 `package.json` 使用 `"license": "SEE LICENSE IN LICENSE"`。
