import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import vm from "node:vm"

// package.json sets "type": "module" while the Psychoscript GUI folder is
// CommonJS. Evaluate gui/format.js as a CommonJS module without touching disk.
function loadGuiModule(relativePath) {
  const source = fs.readFileSync(new URL(relativePath, import.meta.url), "utf8")
  const module = { exports: {} }
  vm.runInNewContext(source, { module, exports: module.exports }, { filename: relativePath })
  return module.exports
}

const format = loadGuiModule("../gui/format.js")
const DAY = 24 * 60 * 60 * 1000
const NOW = new Date(2026, 11, 17, 18, 0, 0).getTime()

function session(id, projectID, createdAgoDays, updatedAgoDays, extra = {}) {
  return {
    id,
    projectID,
    title: `会话 ${id}`,
    time: { created: NOW - createdAgoDays * DAY, updated: NOW - updatedAgoDays * DAY },
    ...extra,
  }
}

test("window normalization and day lookup", () => {
  assert.equal(format.normalizeWindow("7d"), "7d")
  assert.equal(format.normalizeWindow("bogus"), "all")
  assert.equal(format.normalizeWindow(null), "all")
  assert.equal(format.windowDays("all"), null)
  assert.equal(format.windowDays("30d"), 30)
  assert.equal(format.windowLabel("1d"), "最近 1 天")
})

test("filterSessionsByWindow uses the updated time and keeps boundaries", () => {
  const sessions = [
    session("a", "p1", 10, 0.5),
    session("b", "p1", 10, 7),
    session("c", "p1", 10, 7.01),
    session("d", "p1", 10, 31),
  ]
  assert.deepEqual(format.filterSessionsByWindow(sessions, "all", NOW).map((s) => s.id), ["a", "b", "c", "d"])
  assert.deepEqual(format.filterSessionsByWindow(sessions, "1d", NOW).map((s) => s.id), ["a"])
  assert.deepEqual(format.filterSessionsByWindow(sessions, "7d", NOW).map((s) => s.id), ["a", "b"])
  assert.deepEqual(format.filterSessionsByWindow(sessions, "30d", NOW).map((s) => s.id), ["a", "b", "c"])
})

test("groupSessionsByProject filters children, sorts groups and sessions, and keeps unknown projects", () => {
  const projects = [
    { id: "p1", canonical: "D:\\work\\alpha", time: { active: 100 } },
    { id: "p2", canonical: "E:\\work\\beta", name: "自定义项目名", time: { active: 200 } },
    { id: "p3", canonical: "C:\\empty", time: { active: 300 } },
  ]
  const sessions = [
    session("a1", "p1", 25, 20),
    session("a2", "p1", 15, 10),
    session("a3-child", "p1", 2, 0.1, { parentID: "a1" }),
    session("b1", "p2", 3, 2),
    session("b2", "p2", 20, 15),
    session("x1", "missing", 1, 0.5),
  ]

  // Arrays created inside the vm realm have their own Array prototype, so
  // compare host-realm copies.
  const ids = (items) => Array.from(items, (item) => item.id)

  const all = format.groupSessionsByProject(projects, sessions, "all", NOW)
  assert.deepEqual(ids(all), ["__other__", "p2", "p1"])
  assert.equal(all[0].name, "其他项目")
  assert.deepEqual(ids(all[0].sessions), ["x1"])
  assert.equal(all[1].name, "自定义项目名")
  assert.deepEqual(ids(all[1].sessions), ["b1", "b2"])
  assert.equal(all[2].name, "alpha")
  assert.deepEqual(ids(all[2].sessions), ["a2", "a1"])

  const month = format.groupSessionsByProject(projects, sessions, "30d", NOW)
  assert.deepEqual(ids(month), ["__other__", "p2", "p1"])
  assert.deepEqual(ids(month.find((g) => g.id === "p1").sessions), ["a2", "a1"])

  // A 7-day window drops p1 (latest is 10 days old) and p2's b2 (15 days old).
  const week = format.groupSessionsByProject(projects, sessions, "7d", NOW)
  assert.deepEqual(ids(week), ["__other__", "p2"])
  assert.deepEqual(ids(week.find((g) => g.id === "p2").sessions), ["b1"])
  assert.equal(week.find((g) => g.id === "p2").sessions.length, 1)

  // A 1-day window keeps only the unknown project's fresh session.
  const day = format.groupSessionsByProject(projects, sessions, "1d", NOW)
  assert.deepEqual(ids(day), ["__other__"])
  assert.deepEqual(ids(day[0].sessions), ["x1"])

  // An empty window yields no groups.
  const oldSessions = [session("old", "p1", 200, 100)]
  assert.deepEqual(Array.from(format.groupSessionsByProject(projects, oldSessions, "1d", NOW)), [])
})

test("project names fall back to the folder basename", () => {
  assert.equal(format.projectBaseName("D:\\09 研发\\项目 A\\"), "项目 A")
  assert.equal(format.projectBaseName("/home/me/proj"), "proj")
  assert.equal(format.projectDisplayName({ canonical: "C:\\Users\\bricika" }), "bricika")
  assert.equal(format.projectDisplayName({ canonical: "C:\\x", name: "  " }), "x")
  assert.equal(format.projectDisplayName({ canonical: "C:\\x", name: "显示名" }), "显示名")
})

test("formatDateTime renders local YYYY-MM-DD HH:mm", () => {
  const ms = new Date(2026, 0, 2, 3, 4, 5).getTime()
  assert.equal(format.formatDateTime(ms), "2026-01-02 03:04")
  assert.equal(format.formatDateTime(undefined), "—")
  assert.equal(format.formatDateTime("not a date"), "—")
})

test("windowSummary mentions the window and total", () => {
  assert.equal(format.windowSummary("all", 12), "全部时间 · 共 12 条会话")
  assert.equal(format.windowSummary("30d", 3), "最近 30 天内 · 共 3 条会话")
})
