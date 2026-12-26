# 发布指南

本仓库（<https://github.com/Dongtianze/Download-Seek>）对应 npm 包 `dsh-download-seek`，当前版本 `0.1.0`，许可证为 MITNC-1.1。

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

## npm 发布

npm 现在要求发布操作满足以下任一条件：

- 账号已启用 2FA，并且在本机交互执行 `npm publish` 时输入一次性验证码；
- 使用启用了 “Bypass 2FA for automation” 的 Granular Access Token 进行非交互发布。

不要把 token 或验证码写进仓库。使用交互式 2FA 时，先在本机登录：

```powershell
npm login
npm whoami
```

然后在仓库根目录执行：

```powershell
node --test test/download-manager.test.mjs test/api.test.mjs test/locale.test.mjs
npm pack --dry-run
npm publish --access public
```

如果 npm 要求一次性验证码，按提示输入。发布后验证：

```powershell
npm view dsh-download-seek@0.1.0 dist.tarball
npm view dsh-download-seek dist-tags.latest
```

社区实测新包首次发布后 tarball 可能有短暂延迟；在全新 profile 中安装验证时，如果默认解析不到最新版本，请显式带版本号。

## 上架 awesome-dsh-plugin

1. 确认仓库已公开并已推送 npm 发布对应的提交；仓库需要至少存在 1 天，再提交 PR。
2. 给仓库添加 `dsh-plugin` topic，并写好仓库描述。
3. 向 awesome-dsh-plugin 提交 PR，只新增一个 `data/plugins/<owner>__<repo>.yml` 文件：

```yaml
url: https://github.com/Dongtianze/Download-Seek
name: Dongtianze/Download-Seek
category: tools
description:
  en: Background HTTP downloads with live progress in the DSH sidebar and an agent tool to start, list, and cancel them.
  zh: 在 DSH 侧栏显示后台 HTTP 下载任务的实时进度，并提供开始、查看、取消下载的 agent 工具。
```

   icon 与截图是可选项；awesome-dsh-plugin 只接受 GitHub 托管的位图作为图标，并支持仓库根目录的 `screenshots.json` 声明截图。

## 其他上架渠道

- 给仓库添加 `dsh-plugin` topic、发布 npm 后，dsh.works 会自动发现；必要时在 <https://github.com/dshworks/awesome-dsh-plugins> 提 issue。
- 通过表单提交到 DeepSeek Plugin Store：<https://github.com/Ericwong5021/deepseek-plugin-store/issues/new?template=plugin-submission.yml>。

## 发布前检查

```powershell
node --check index.js
node --check client.js
node --test test/download-manager.test.mjs test/api.test.mjs test/locale.test.mjs
npm pack --dry-run
```

建议发布前确认：`package.json` 的 `repository` 与目标 GitHub 仓库一致，`engines.dsh` 与当前验证版本一致，locale 文件和 `icon.svg` 都在 tarball 里，README 中有安装与使用说明。许可证为自定义的 MITNC-1.1，因此 `package.json` 使用 `"license": "SEE LICENSE IN LICENSE"`。
