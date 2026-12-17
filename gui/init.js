"use strict"

/**
 * opencode-project-sessions GUI half for OpenCode Desktop 2.6+ (Psychoscript).
 *
 * Adds a compact button to the left navigation sidebar header and a command
 * (/project-sessions). Both open a dialog that groups root sessions by project:
 * the left column lists projects, the right column lists that project's
 * sessions with creation and last-modified times.
 *
 * Read-only: it only calls GET endpoints on the active server and asks no
 * privileged capabilities.
 */

const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")
const format = require("./format.js")

const DIALOG_ID = "project-sessions-dialog"
const WINDOW_STORE = "session-window"
const STALE_MS = 30 * 1000
const PAGE_LIMIT = 200
const MAX_PAGES = 100

function errorText(cause) {
  if (cause === null || cause === undefined) return "未知错误"
  if (typeof cause === "string") return cause
  if (cause.message) return String(cause.message)
  return String(cause)
}

function clean(items) {
  const out = []
  const list = Array.isArray(items) ? items : [items]
  for (const item of list) {
    if (item === null || item === undefined || item === false) continue
    if (Array.isArray(item)) {
      for (const inner of clean(item)) out.push(inner)
    } else {
      out.push(item)
    }
  }
  return out
}

module.exports = plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server")
  const Dialog = ctx.GetService("Dialog")
  const Tabs = ctx.GetService("Tabs")
  const Store = ctx.GetService("Store")

  const changed = ctx.CreateSignal()
  const windowStore = Store.Value(WINDOW_STORE, "all")

  const state = {
    projects: null,
    sessions: null,
    loading: false,
    loadedAt: 0,
    error: null,
    selectedProjectId: null,
  }

  let disposed = false
  if (ctx.Disposing && ctx.Disposing.Connect) {
    ctx.Disposing.Connect(() => {
      disposed = true
    })
  }

  windowStore.Changed.Connect(() => {
    changed.Fire()
  })

  /* ----------------------------------------------------------------------- */
  /* Data                                                                    */
  /* ----------------------------------------------------------------------- */

  async function getJson(path) {
    const res = await Server.RequestAsync("GET", path)
    if (!res || !res.ok) {
      const body = res && res.json
      const message =
        (body && (body.message || body.error || body._tag)) ||
        (res && res.error) ||
        `HTTP ${res && res.status ? res.status : "?"}`
      throw new Error(String(message))
    }
    return res.json
  }

  async function fetchProjects() {
    const body = await getJson("/api/project")
    if (Array.isArray(body)) return body
    if (body && Array.isArray(body.data)) return body.data
    return []
  }

  async function fetchAllSessions() {
    const seen = new Map()
    let cursor = null
    let pages = 0
    while (pages < MAX_PAGES) {
      const query = ["parentID=null", "order=desc", `limit=${PAGE_LIMIT}`]
      if (cursor) query.push(`cursor=${Server.EncodeUri(String(cursor))}`)
      const body = await getJson(`/api/session?${query.join("&")}`)
      const data = Array.isArray(body) ? body : body && Array.isArray(body.data) ? body.data : []
      for (const item of data) {
        if (item && item.id && !seen.has(item.id)) seen.set(String(item.id), item)
      }
      const next = body && body.cursor && body.cursor.next ? String(body.cursor.next) : ""
      if (!next || next === cursor) break
      cursor = next
      pages += 1
    }
    return Array.from(seen.values())
  }

  async function loadData() {
    if (state.loading) return
    state.loading = true
    state.error = null
    changed.Fire()
    try {
      const projects = await fetchProjects()
      const sessions = await fetchAllSessions()
      state.projects = projects
      state.sessions = sessions
      state.loadedAt = Date.now()
    } catch (cause) {
      state.error = errorText(cause)
    } finally {
      state.loading = false
      changed.Fire()
    }
  }

  /* ----------------------------------------------------------------------- */
  /* Window range and navigation                                             */
  /* ----------------------------------------------------------------------- */

  function currentWindow() {
    return format.normalizeWindow(windowStore.Get())
  }

  function setWindow(value) {
    windowStore.Set(format.normalizeWindow(value))
    changed.Fire()
  }

  function openDialog() {
    Dialog.Open(DIALOG_ID)
    const stale = !state.sessions || Date.now() - state.loadedAt > STALE_MS
    if (stale && !state.loading) void loadData()
    changed.Fire()
  }

  function openSession(session) {
    if (!session || !session.id) return
    try {
      Tabs.Open({ sessionId: String(session.id) })
    } finally {
      Dialog.Close()
    }
  }

  function ensureLoaded() {
    if (disposed || state.loading || state.sessions) return
    task.defer(() => {
      if (!disposed && !state.loading && !state.sessions) void loadData()
    })
  }

  /* ----------------------------------------------------------------------- */
  /* UI helpers                                                              */
  /* ----------------------------------------------------------------------- */

  function text(content, props) {
    return ui.text(String(content), props || {})
  }

  function row(props, children) {
    return ui.row(props, clean(children))
  }

  function col(props, children) {
    return ui.col(props, clean(children))
  }

  function errorBanner(message) {
    return col({ w: "full", pad: 6, radius: 6, fill: "status-danger-bg", shrink: false }, [
      text(message, { size: 11, color: "status-danger", wrap: true }),
    ])
  }

  function centeredState(children) {
    return col({ w: "full", grow: 1, minH: 0, align: "center", justify: "center", gap: 8 }, clean(children))
  }

  /* ----------------------------------------------------------------------- */
  /* Rows                                                                    */
  /* ----------------------------------------------------------------------- */

  function projectRow(group, active) {
    return col(
      {
        key: group.id,
        w: "full",
        gap: 3,
        pad: 10,
        radius: 8,
        selected: active,
        hover: "surface-hover",
        focusable: true,
        onPress: () => {
          state.selectedProjectId = group.id
          changed.Fire()
        },
      },
      [
        row({ w: "full", gap: 6, align: "center" }, [
          text(group.name, {
            size: 12,
            weight: active ? "semibold" : "medium",
            grow: 1,
            minW: 0,
            truncate: true,
            help: group.name,
          }),
          text(String(group.sessions.length), { size: 10, color: "text-weak", shrink: false }),
        ]),
        group.canonical
          ? text(group.canonical, { size: 10, color: "text-weak", w: "full", truncate: true, help: group.canonical })
          : null,
      ],
    )
  }

  function sessionRow(session) {
    const rawTitle = session && session.title ? String(session.title).trim() : ""
    const title = rawTitle || "（无标题）"
    const created = format.formatDateTime(format.sessionCreated(session))
    const updated = format.formatDateTime(format.sessionUpdated(session))
    return row(
      {
        key: String(session.id),
        w: "full",
        gap: 12,
        pad: 10,
        radius: 8,
        align: "center",
        hover: "surface-hover",
        focusable: true,
        onPress: () => openSession(session),
      },
      [
        row({ gap: 6, align: "center", grow: 1, minW: 0 }, [
          text(title, { size: 12, weight: "medium", grow: 1, minW: 0, truncate: true, help: title }),
          session.archived ? ui.pill({ text: "已归档", tone: "warning" }) : null,
        ]),
        col({ gap: 2, w: 168, shrink: false, align: "end" }, [
          text(`创建 ${created}`, { size: 10, color: "text-weak", tabular: true, noWrap: true }),
          text(`修改 ${updated}`, { size: 10, color: "text-weak", tabular: true, noWrap: true }),
        ]),
      ],
    )
  }

  /* ----------------------------------------------------------------------- */
  /* Dialog                                                                  */
  /* ----------------------------------------------------------------------- */

  function renderDialog(view) {
    ensureLoaded()

    const win = currentWindow()
    const groups =
      state.sessions && state.projects
        ? format.groupSessionsByProject(state.projects, state.sessions, win, Date.now())
        : []

    let selected = null
    if (state.selectedProjectId) {
      selected = groups.find((group) => group.id === state.selectedProjectId) || null
    }
    if (!selected && groups.length > 0) selected = groups[0]

    const totalShown = groups.reduce((sum, group) => sum + group.sessions.length, 0)

    const toolbar = row({ w: "full", gap: 10, align: "center", shrink: false }, [
      text("显示", { size: 11, color: "text-weak", shrink: false }),
      ui.select({
        key: "window-select",
        value: win,
        options: format.WINDOW_OPTIONS,
        w: 130,
        onChange: (event) => setWindow(event && event.value),
      }),
      text(format.windowSummary(win, totalShown), { size: 11, color: "text-weak", grow: 1, truncate: true }),
      ui.button({
        key: "refresh",
        text: "刷新",
        size: "small",
        variant: "ghost",
        loading: state.loading,
        disabled: state.loading,
        onPress: () => void loadData(),
      }),
    ])

    let content = null

    if (!state.sessions && state.loading) {
      content = centeredState([
        ui.loader({ size: 20 }),
        text("正在读取项目和会话…", { size: 12, color: "text-weak" }),
      ])
    } else if (!state.sessions && !state.error) {
      content = centeredState([
        text("尚未读取数据", { size: 12, color: "text-weak" }),
        ui.button({
          key: "load-now",
          text: "立即读取",
          size: "small",
          variant: "outline",
          onPress: () => void loadData(),
        }),
      ])
    } else if (!state.sessions && state.error) {
      content = centeredState([
        text(state.error, { size: 12, color: "status-danger", wrap: true }),
        ui.button({
          key: "retry",
          text: "重试",
          size: "small",
          variant: "outline",
          onPress: () => void loadData(),
        }),
      ])
    } else if (groups.length === 0) {
      const emptyChildren = [
        text(win === "all" ? "还没有任何会话" : `${format.windowLabel(win)}内没有会话`, {
          size: 13,
          weight: "medium",
        }),
        text(
          win === "all"
            ? "开始一个新会话后，这里会按项目列出。"
            : "可以切换时间范围，或直接查看全部会话。",
          { size: 11, color: "text-weak", wrap: true },
        ),
      ]
      if (win !== "all") {
        emptyChildren.push(
          ui.button({
            key: "show-all",
            text: "显示全部会话",
            size: "small",
            variant: "outline",
            onPress: () => setWindow("all"),
          }),
        )
      }
      content = centeredState(emptyChildren)
    } else if (selected) {
      const versionBase = `${changed.Version()}:${windowStore.Version()}:${win}`
      const listKey = groups.map((group) => `${group.id}:${group.sessions.length}:${group.latestUpdated}`).join(",")

      const projectsList = ui.virtualList({
        key: "projects-list",
        count: groups.length,
        estimatedRowHeight: 54,
        version: `${versionBase}:${listKey}:${selected.id}`,
        rowKey: (index) => groups[index].id,
        w: 252,
        h: "full",
        gap: 4,
        renderRow: (index) => projectRow(groups[index], groups[index].id === selected.id),
      })

      const sessions = selected.sessions
      const sessionsList = ui.virtualList({
        key: "sessions-list",
        count: sessions.length,
        estimatedRowHeight: 56,
        version: `${versionBase}:${selected.id}:${sessions.length}:${sessions[0] ? sessions[0].id : ""}`,
        rowKey: (index) => String(sessions[index].id),
        w: "full",
        grow: 1,
        minH: 0,
        gap: 4,
        renderRow: (index) => sessionRow(sessions[index]),
      })

      content = row({ w: "full", grow: 1, minH: 0, gap: 12 }, [
        projectsList,
        ui.divider({ vertical: true, color: "border-weak" }),
        col({ grow: 1, minW: 0, h: "full", minH: 0, gap: 8 }, [
          col({ w: "full", gap: 4, shrink: false }, [
            row({ w: "full", gap: 8, align: "center" }, [
              text(selected.name, { size: 14, weight: "semibold", grow: 1, minW: 0, truncate: true, help: selected.name }),
              text(`${selected.sessions.length} 条`, { size: 10, color: "text-weak", shrink: false }),
            ]),
            selected.canonical
              ? text(selected.canonical, {
                  size: 10,
                  color: "text-weak",
                  w: "full",
                  truncate: true,
                  selectable: true,
                  help: selected.canonical,
                })
              : null,
          ]),
          sessionsList,
        ]),
      ])
    }

    // Inner padding keeps the toolbar, lists and divider clear of the dialog frame.
    return col({ w: "full", h: "full", gap: 10, minH: 0, pad: 16 }, [
      toolbar,
      state.error && state.sessions ? errorBanner(state.error) : null,
      content,
    ])
  }

  /* ----------------------------------------------------------------------- */
  /* Contributions                                                           */
  /* ----------------------------------------------------------------------- */

  ctx.AddSlot({
    id: "button",
    at: "sidebar.header",
    order: 50,
    render: () =>
      ui.iconButton({
        key: "project-sessions-button",
        icon: "bullet-list",
        label: "项目会话",
        help: "按项目查看历史会话",
        variant: "ghost",
        size: "small",
        onPress: () => openDialog(),
      }),
  })

  ctx.AddCommand({
    id: "open",
    title: "按项目查看会话",
    description: "按项目分组查看历史会话，显示创建时间与最后修改时间",
    keywords: "projects sessions history 项目 会话 历史 时间",
    slash: { name: "project-sessions" },
    run: () => openDialog(),
  })

  ctx.AddDialog({
    id: DIALOG_ID,
    title: "项目会话",
    size: "x-large",
    render: (view) =>
      view.Memo("project-sessions-dialog", `${changed.Version()}:${windowStore.Version()}`, () => renderDialog(view)),
  })
})
