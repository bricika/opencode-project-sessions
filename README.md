# opencode-project-sessions

[![npm](https://img.shields.io/npm/v/opencode-project-sessions)](https://www.npmjs.com/package/opencode-project-sessions)
[![license](https://img.shields.io/npm/l/opencode-project-sessions)](LICENSE)

OpenCode Desktop（2.6.0+）的「项目会话」插件：左侧导航栏头部新增一个按钮，点击打开弹窗，按项目浏览全部历史会话，并显示每条会话的创建时间与最后修改时间。

![项目会话弹窗](https://raw.githubusercontent.com/bricika/opencode-project-sessions/main/docs/images/hero.png)

*弹窗左侧是有会话的项目列表（按最近会话时间倒序，显示项目名、路径、会话数），右侧是选中项目的会话列表与创建 / 修改时间*

## 功能

- **按项目分组**：左侧只列有会话的项目；右侧列出该项目的根会话（`parentID=null`，不含 subagent 子会话；已归档会话带「已归档」标记）
- **创建 / 修改时间**：每条会话右侧显示 `创建 YYYY-MM-DD HH:mm` 与 `修改 YYYY-MM-DD HH:mm`（本地时区）
- **时间范围筛选**：全部 / 最近 1、7、30、90、180 天，按最后修改时间过滤，选择会持久化保存
- **快捷打开**：点击会话直接打开并关闭弹窗；长列表用虚拟列表渲染
- **只读且轻量**：只调用本机服务的只读 GET 接口（`/api/project`、`/api/session`），不申请任何特权能力

## 安装

要求 **OpenCode Desktop 2.6.0 或更新版本**。npm 安装（推荐）：

```powershell
opencode plugin add opencode-project-sessions
```

首次加载时 Desktop 会请求启用 **Project Sessions**（不申请敏感权限），点启用即可；如果没有出现，在 **Settings > Extensions > Plugins** 里点 **Reload**，或重启一次 Desktop。卸载：`opencode plugin remove opencode-project-sessions`。

<details>
<summary>手动配置 / 从 GitHub 安装</summary>

手动加到全局 `~/.config/opencode/opencode.jsonc` 的 `plugins` 数组：`"opencode-project-sessions"`。

或从 GitHub 安装（末尾可加 `#v0.1.3` 固定版本）：

```powershell
opencode plugin add github:bricika/opencode-project-sessions
```

</details>

## 使用

- 左侧导航栏头部按钮（悬停提示「按项目查看历史会话」）：点击打开弹窗。
- 命令面板 / 斜杠命令 `/project-sessions`：侧栏隐藏时也可用。

## 数据与限制

弹窗一次拉取会话后缓存，每次打开若超过 30 秒会自动刷新，也可点「刷新」。左侧只列当前时间窗口内还有会话的项目，计数为窗口内数量，时间范围按最后修改时间过滤，日期按系统本地时区显示。插件为纯 GUI 插件，不申请任何特权能力、不修改应用文件、不联网、不上传任何数据。

## 开发与许可

```powershell
npm install; npm run check:gui; npm test   # 安装依赖、GUI 语法检查、纯函数测试
```

GUI 入口是 `gui/plugin.toml`（Psychoscript manifest，`contract = "1.21"`，无 capabilities）+ `gui/init.js`（侧栏按钮、命令、弹窗、加载与渲染）+ `gui/format.js`（时间范围过滤、按项目分组排序、时间格式化）。修改 `package.json` exports 或后台服务缓存了旧 manifest 时，需重启一次 Desktop 或后台服务。MIT License。
