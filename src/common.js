export const pad = (n) => String(n).padStart(2, '0')
export const dateKey = (year, month, day) =>
  `${String(year).padStart(4, '0')}-${pad(month)}-${pad(day)}`

export function today(now = new Date()) {
  return dateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

// Compare calendar days, not elapsed hours across a daylight-saving change.
export function daysBetween(first, last) {
  return (Date.parse(last) - Date.parse(first)) / 86400000
}

export function addDays(key, days) {
  const [y, m, d] = key.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d) + days * 86400000)
  return dateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())
}

export function validDate(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
  const d = new Date(key)
  return (
    Number.isFinite(d.getTime()) &&
    dateKey(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()) === key
  )
}

export const zh = () => nt.context.language === 'zh'
export const tr = (cn, en) => (zh() ? cn : en)
export const escape = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
export const plain = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined))

export async function readAll(prefix, normalize) {
  const keys = (await nt.storage.keys()).filter((key) => key.startsWith(prefix))
  const rows = []
  // Keep a large history from flooding the host bridge with concurrent calls.
  for (let i = 0; i < keys.length; i += 24) {
    const batch = await Promise.all(
      keys.slice(i, i + 24).map(async (key) => {
        const value = await nt.storage.get(key)
        if (!value || typeof value !== 'object' || Array.isArray(value)) return null
        return normalize(value, key.slice(prefix.length))
      }),
    )
    rows.push(...batch.filter(Boolean))
  }
  return rows
}

export function watchPage(load, draw, fail) {
  let generation = 0
  let lastDay = today()
  let timer
  async function refresh() {
    clearTimeout(timer)
    const current = ++generation
    try {
      const rows = await load()
      if (current === generation) draw(rows)
    } catch (err) {
      if (current === generation) fail(err)
    }
  }
  nt.on('data', () => {
    clearTimeout(timer)
    timer = setTimeout(refresh, 70)
  })
  setInterval(() => {
    const day = today()
    if (day !== lastDay) {
      lastDay = day
      void refresh()
    }
  }, 60000)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void refresh()
  })
  void refresh()
  return refresh
}

// A widget callback must finish its work before returning to the host.
export function runBackground(sync, action) {
  let pending = Promise.resolve()
  function enqueue(work) {
    pending = pending.then(work).catch((e) => console.error(e))
    return pending
  }
  let updating
  const update = () => {
    updating ??= enqueue(sync).finally(() => {
      updating = undefined
    })
    return updating
  }
  nt.on('card.refresh', update)
  nt.on('card.action', (event) =>
    enqueue(async () => {
      await action(event)
      await sync()
    }),
  )
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void update()
  })
  window.addEventListener('online', update)
  setInterval(update, 60000)
  void update()
}
