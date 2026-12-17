# opencode-project-sessions

OpenCode Desktop（2.6.0+，Psychoscript GUI 插件）的「项目会话」入口：

- 左侧导航栏头部新增一个图标按钮（`bullet-list`），点击弹窗；
- 弹窗左侧是**有会话的项目列表**（按最近会话时间倒序，显示项目名、路径、会话数），右侧是选中项目的**历史会话列表**；
- 每条会话右侧显示两行时间：`创建 YYYY-MM-DD HH:mm` 与 `修改 YYYY-MM-DD HH:mm`（本地时区）；
- 顶部可设置时间范围：全部 / 最近 1 天 / 最近 7 天 / 最近 30 天 / 最近 90 天 / 最近 180 天，按会话最后修改时间过滤；选择会持久化保存；
- 点击会话直接打开（并关闭弹窗）；长列表用虚拟列表渲染。

纯 GUI 插件：只调用本机服务的只读 GET 接口（`/api/project`、`/api/session`），不申请任何特权能力。

## 安装

要求 **OpenCode Desktop 2.6.0 或更新版本**。

从 npm 安装（推荐）：

```powershell
opencode plugin add opencode-project-sessions
```

或手动加到全局 `~/.config/opencode/opencode.jsonc`：

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-project-sessions"]
}
```

### 从 GitHub 安装

```powershell
opencode plugin add github:bricika/opencode-project-sessions
```

固定版本：

```powershell
opencode plugin add github:bricika/opencode-project-sessions#v0.1.0
```

### 本地目录安装（开发）

```jsonc
{
  "plugins": [
    "C:/Users/bricika/Documents/opencode-project-sessions"
  ]
}
```

保存后 OpenCode 会识别新插件；首次加载时 Desktop 会请求启用 **Project Sessions**（不申请敏感权限），点启用即可。如果弹窗没有出现，在 **Settings > Extensions > Plugins** 里点 **Reload**，或重启一次 Desktop。

## 使用

- 左侧栏头部按钮：鼠标悬停提示「按项目查看历史会话」；
- 或命令面板 / 斜杠命令 `/project-sessions`（侧栏隐藏时也可用）。

## 数据口径

- 只列根会话（`parentID=null`，不显示 subagent 子会话）；包含已归档会话并带「已归档」标记；
- 分页遍历 `/api/session`（`order=desc&limit=200` + `cursor.next`），一次拉取后缓存，每次打开弹窗若超过 30 秒会自动刷新，也可点「刷新」；
- 时间范围按 `time.updated` 过滤；左侧只列窗口内还有会话的项目，计数为窗口内数量。

## 开发

```powershell
npm install
npm run check:gui   # GUI 语法检查
npm test            # 纯函数测试（gui/format.js）
```

目录：

- `gui/plugin.toml`：Psychoscript manifest（`contract = "1.21"`，无 capabilities，声明 `session-window` store）；
- `gui/init.js`：窗口半（侧栏槽位按钮、命令、弹窗、加载与渲染）；
- `gui/format.js`：纯函数（时间范围过滤、按项目分组排序、时间格式化）；
- `gui/tsconfig.json`：编辑器类型检查（`@opencode/plugin` 类型）。

修改 `package.json` exports 或后台服务缓存了旧 manifest 时，需要重启一次 Desktop 或后台服务。
