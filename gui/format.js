"use strict"

/**
 * Pure helpers for the project-sessions GUI plugin.
 * CommonJS and dependency-free so the host (Psychoscript) and Node tests can
 * both load it.
 */

const WINDOW_OPTIONS = [
  { value: "all", label: "全部" },
  { value: "1d", label: "最近 1 天" },
  { value: "7d", label: "最近 7 天" },
  { value: "30d", label: "最近 30 天" },
  { value: "90d", label: "最近 90 天" },
  { value: "180d", label: "最近 180 天" },
]

const WINDOW_DAYS = {
  all: null,
  "1d": 1,
  "7d": 7,
  "30d": 30,
  "90d": 90,
  "180d": 180,
}

const WINDOW_LABELS = {
  all: "全部",
  "1d": "最近 1 天",
  "7d": "最近 7 天",
  "30d": "最近 30 天",
  "90d": "最近 90 天",
  "180d": "最近 180 天",
}

const UNKNOWN_PROJECT_ID = "__other__"
const DAY_MS = 24 * 60 * 60 * 1000

function normalizeWindow(value) {
  const key = typeof value === "string" ? value : "all"
  return Object.prototype.hasOwnProperty.call(WINDOW_DAYS, key) ? key : "all"
}

function windowLabel(value) {
  return WINDOW_LABELS[normalizeWindow(value)]
}

function windowDays(value) {
  return WINDOW_DAYS[normalizeWindow(value)]
}

function sessionUpdated(session) {
  const time = session && session.time ? session.time : null
  const updated = Number(time && time.updated)
  if (Number.isFinite(updated)) return updated
  const created = Number(time && time.created)
  return Number.isFinite(created) ? created : 0
}

function sessionCreated(session) {
  const time = session && session.time ? session.time : null
  const created = Number(time && time.created)
  return Number.isFinite(created) ? created : 0
}

/** Root sessions only: subagent child sessions carry a parentID. */
function isRootSession(session) {
  return !!(session && session.id && !session.parentID)
}

function filterSessionsByWindow(sessions, windowKey, now) {
  const list = Array.isArray(sessions) ? sessions : []
  const days = windowDays(windowKey)
  if (days === null) return list.slice()
  const current = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const cutoff = current - days * DAY_MS
  return list.filter((session) => sessionUpdated(session) >= cutoff)
}

function sortSessionsByUpdated(sessions) {
  return (Array.isArray(sessions) ? sessions : []).slice().sort((a, b) => {
    const byUpdated = sessionUpdated(b) - sessionUpdated(a)
    if (byUpdated !== 0) return byUpdated
    const byCreated = sessionCreated(b) - sessionCreated(a)
    if (byCreated !== 0) return byCreated
    const idA = String(a && a.id ? a.id : "")
    const idB = String(b && b.id ? b.id : "")
    return idA < idB ? -1 : idA > idB ? 1 : 0
  })
}

function projectBaseName(canonical) {
  const text = String(canonical || "").replace(/[\\/]+$/, "")
  if (!text) return ""
  const parts = text.split(/[\\/]+/).filter(Boolean)
  return parts.length ? parts[parts.length - 1] : text
}

function projectDisplayName(project) {
  if (project && typeof project.name === "string" && project.name.trim() !== "") return project.name.trim()
  const base = projectBaseName(project && project.canonical)
  return base || String((project && project.canonical) || "未命名项目")
}

function projectActivity(project) {
  const time = project && project.time ? project.time : null
  const active = Number(time && time.active)
  if (Number.isFinite(active)) return active
  const updated = Number(time && time.updated)
  return Number.isFinite(updated) ? updated : 0
}

/**
 * Group root sessions by project and filter them by the selected time window.
 *
 * Returns only projects that have at least one session inside the window,
 * sorted by their newest (filtered) session update time. Sessions from a
 * projectID missing from /api/project land in a trailing "其他项目" bucket.
 *
 * @param {any[]} projects raw /api/project rows
 * @param {any[]} sessions raw /api/session rows
 * @param {string} windowKey "all" | "1d" | "7d" | "30d" | "90d" | "180d"
 * @param {number} now epoch milliseconds used for the cutoff
 */
function groupSessionsByProject(projects, sessions, windowKey, now) {
  const key = normalizeWindow(windowKey)
  const projectList = Array.isArray(projects) ? projects : []
  const roots = filterSessionsByWindow(
    (Array.isArray(sessions) ? sessions : []).filter(isRootSession),
    key,
    now,
  )
  const sorted = sortSessionsByUpdated(roots)

  const byId = new Map()
  const groups = []
  for (const project of projectList) {
    if (!project || !project.id) continue
    if (byId.has(project.id)) continue
    const group = {
      id: String(project.id),
      name: projectDisplayName(project),
      canonical: typeof project.canonical === "string" ? project.canonical : "",
      sessions: [],
      latestUpdated: 0,
      activity: projectActivity(project),
    }
    byId.set(group.id, group)
    groups.push(group)
  }

  const other = {
    id: UNKNOWN_PROJECT_ID,
    name: "其他项目",
    canonical: "",
    sessions: [],
    latestUpdated: 0,
    activity: 0,
  }

  for (const session of sorted) {
    const projectID = session && session.projectID ? String(session.projectID) : ""
    let group = projectID ? byId.get(projectID) : undefined
    if (!group) group = other
    group.sessions.push(session)
    const updated = sessionUpdated(session)
    if (updated > group.latestUpdated) group.latestUpdated = updated
  }

  if (other.sessions.length > 0) groups.push(other)

  return groups
    .filter((group) => group.sessions.length > 0)
    .sort((a, b) => {
      if (b.latestUpdated !== a.latestUpdated) return b.latestUpdated - a.latestUpdated
      if (b.activity !== a.activity) return b.activity - a.activity
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
    })
}

function pad2(value) {
  return String(value).padStart(2, "0")
}

/** Local time formatted as YYYY-MM-DD HH:mm. */
function formatDateTime(value) {
  if (value === null || value === undefined || value === "") return "—"
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return "—"
  return (
    `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ` +
    `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  )
}

function windowSummary(windowKey, total) {
  const key = normalizeWindow(windowKey)
  const count = Number.isFinite(Number(total)) ? Number(total) : 0
  if (key === "all") return `全部时间 · 共 ${count} 条会话`
  return `${windowLabel(key)}内 · 共 ${count} 条会话`
}

module.exports = {
  WINDOW_OPTIONS,
  WINDOW_DAYS,
  WINDOW_LABELS,
  UNKNOWN_PROJECT_ID,
  DAY_MS,
  normalizeWindow,
  windowLabel,
  windowDays,
  sessionUpdated,
  sessionCreated,
  isRootSession,
  filterSessionsByWindow,
  sortSessionsByUpdated,
  projectBaseName,
  projectDisplayName,
  groupSessionsByProject,
  formatDateTime,
  windowSummary,
}
