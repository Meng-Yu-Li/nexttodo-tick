import { escape, today, validDate } from './common.js'
import { readItems, summary, cardName, quickLog } from './model.js'

export const SETTINGS = 'widget:v1'
export const CARD = 'today'

export async function preferences() {
  const data = await nt.storage.get(SETTINGS)
  return {
    enabled: data?.enabled !== false,
    titles: data?.titles !== false,
    quick: data?.quick !== false,
    lang: data?.lang || nt.context.language,
  }
}

export function makeCard(items, prefs, day) {
  const cn = prefs.lang === 'zh'
  const { value, label, rows } = summary(items, day, cn)
  const title = cn ? cardName.zh : cardName.en
  const visible = prefs.titles ? rows.slice(0, 4) : []
  const shortcut =
    prefs.titles && (!quickLog || prefs.quick)
      ? `<span class="shortcut" data-shortcut="${quickLog ? 'log' : 'add'}">${quickLog ? (cn ? '打卡' : 'Log') : cn ? '添加' : 'Add'}</span>`
      : ''
  const content = visible
    .map(({ id, title, caption, done }) => {
      const add = quickLog && prefs.quick && !done
      const action = add
        ? ` data-action="add:${day}:${escape(id)}" aria-label="${escape((cn ? '记录今天 ' : 'Log today ') + title)}"`
        : ''
      const link = id.length <= 64 ? ` data-open="${cardName.page}" data-item="${escape(id)}"` : ''
      return `<div class="line"><span class="name"${link}>${escape(title)}</span><span class="caption">${escape(caption)}</span>${add ? `<span class="plus"${action}>+</span>` : ''}</div>`
    })
    .join('')
  const text = [day, label, ...visible.map((r) => r.title + ' ' + r.caption)].join('\n')
  return {
    title,
    text: Array.from(text).slice(0, 198).join(''),
    value,
    html: `<div class="summary"><div class="head"><b>${title}</b><span class="date">${day.slice(5)}</span>${shortcut}<span class="refresh" data-action="refresh" aria-label="${cn ? '刷新' : 'Refresh'}">↻</span></div>
      <div class="lead"><b>${escape(value)}</b><span>${escape(label)}</span></div>${content}</div>`,
  }
}

let queue = Promise.resolve()
export function publish(items) {
  const next = queue.then(() => update(items))
  queue = next.catch(() => {})
  return next
}

async function update(items) {
  // Read the switch again after fetching records. A user may hide titles or
  // turn off the widget while another page is loading a long history.
  if (!items && (await preferences()).enabled) items = await readItems()
  const previous = (await nt.cards.list()).find((e) => e.name === CARD)?.card
  const prefs = await preferences()
  if (!prefs.enabled) {
    if (previous) await nt.cards.set(CARD, null)
    return
  }
  if (!items) return
  let day = today()
  const previousDay = previous?.text?.slice(0, 10)
  if (validDate(previousDay) && previousDay > day) {
    // A privacy change must still remove titles or logging actions immediately.
    if (prefs.titles && prefs.quick) return
    day = previousDay
  }
  const card = makeCard(items, prefs, day)
  if (previous && Object.keys(card).every((key) => card[key] === previous[key])) return
  await nt.cards.set(CARD, card)
}

export async function handleCard({ card, action }) {
  if (card !== CARD || !quickLog) return
  const match = /^add:(\d{4}-\d{2}-\d{2}):(.+)$/.exec(action)
  if (!match || match[1] !== today()) return
  const prefs = await preferences()
  if (!prefs.enabled || !prefs.quick || !prefs.titles) return
  await quickLog(match[2], match[1])
}
