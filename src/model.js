import { daysBetween, plain, readAll, today, tr, validDate } from './common.js'

export const cardName = { zh: '记一记', en: 'Tick', page: 'tick' }
export function normalize(item, id) {
  if (!item || typeof item.title !== 'string' || !id) return null
  const dates = Array.isArray(item.dates) ? item.dates.filter(validDate) : []
  return { ...item, id, dates: [...new Set(dates)].sort().reverse() }
}
export const readItems = () => readAll('t:', normalize)
const get = async (id) => normalize(await nt.storage.get('t:' + id), id)

export function ordered(items) {
  return [...items].sort((a, b) => {
    const left = a.dates[0],
      right = b.dates[0]
    if (!left && !right) return a.created - b.created || a.id.localeCompare(b.id)
    return (
      (right ?? '').localeCompare(left ?? '') ||
      a.title.localeCompare(b.title, 'zh') ||
      a.id.localeCompare(b.id)
    )
  })
}
export function stats({ dates }) {
  const count = dates.length
  const average =
    count < 2 ? null : Math.round((daysBetween(dates.at(-1), dates[0]) * 10) / (count - 1)) / 10
  return { count, average }
}
export function since(date, day, cn) {
  if (!date) return cn ? '还没记过' : 'Never'
  const n = daysBetween(date, day)
  if (n === 0) return cn ? '今天' : 'Today'
  if (n === 1) return cn ? '昨天' : 'Yesterday'
  if (n < 0) return date
  return cn ? `${n} 天前` : `${n} d ago`
}

export async function saveItem(draft, initial) {
  const latest = initial ? await get(initial.id) : { ...draft, dates: [] }
  if (!latest)
    throw Error(tr('记录已删除，请返回列表', 'This item was removed. Go back to the list.'))
  for (const field of ['title', 'tag', 'note']) {
    const value = draft[field]?.trim() || undefined
    if (!initial || value !== initial[field]) latest[field] = value
  }
  await nt.storage.set('t:' + draft.id, plain(latest))
}

// Explicit intent protects against duplicate taps and stale widget actions.
export async function setDay(id, date, wanted) {
  if (!validDate(date) || date > today())
    throw Error(tr('只能记录今天及以前的日期', 'Choose today or an earlier day'))
  const item = await get(id)
  if (!item) return false
  if (item.dates.includes(date) === wanted) return false
  item.dates = wanted
    ? [...item.dates, date].sort().reverse()
    : item.dates.filter((d) => d !== date)
  await nt.storage.set('t:' + id, item)
  return true
}
export const quickLog = (id, date) => setDay(id, date, true)

const searchKey = (text) => (text ?? '').trim().toLowerCase()
export function shortcutRows(items, query, day, cn) {
  const key = searchKey(query)
  const matches = items.filter(
    (item) => searchKey(item.title).includes(key) || searchKey(item.tag).includes(key),
  )
  const tags = new Map(matches.map((item) => [item.id, item.tag]))
  return {
    rows: summary(matches, day, cn).rows.map((row) => ({ ...row, tag: tags.get(row.id) })),
    canCreate: !!key && !matches.some((item) => searchKey(item.title) === key),
  }
}

export async function createLoggedItem(name) {
  const title = name.trim()
  if (!title || title.length > 40) throw Error(tr('请检查名称', 'Check the name'))
  if ((await readItems()).some((item) => searchKey(item.title) === searchKey(title))) {
    throw Error(tr('已有同名事项，请从列表选择', 'Choose the existing item from the list'))
  }
  const id = nt.id()
  await nt.storage.set('t:' + id, { id, title, created: Date.now(), dates: [today()] })
}

export function summary(items, day, cn) {
  const rows = ordered(items).map((item) => ({
    id: item.id,
    title: item.title,
    done: item.dates.includes(day),
    caption: since(item.dates[0], day, cn),
  }))
  const count = rows.filter((r) => r.done).length
  // Quick actions stay near the top, starting with the longest gaps.
  const pending = rows.filter((r) => !r.done).reverse()
  return {
    value: `${count}/${rows.length}`,
    label: cn ? '今天已记' : 'Logged today',
    rows: [...pending, ...rows.filter((r) => r.done)],
  }
}
