import { dateKey, escape, pad, today, tr, watchPage, zh } from './common.js'
import { ordered, readItems, reorderItems, saveItem, setDay, since, stats } from './model.js'
import {
  app,
  back,
  bindTitle,
  button,
  chip,
  click,
  commit,
  controls,
  editActions,
  find,
  focusInput,
  listen,
  listBody,
  loadFailed,
  row,
  titleField,
} from './view.js'
import { publish } from './widget.js'
import './tick.css'

let items = []
let screen = { name: 'list' }
let tag = ''
let itemLink = nt.context.item
let loaded = false
let sorting = false
let drag = null
let suppressClick = false
const tags = () => [...new Set(items.map((item) => item.tag).filter(Boolean))]
const dateText = (key) => {
  if (!zh()) return key
  const [y, m, d] = key.split('-').map(Number)
  return `${y}年${m}月${d}日`
}
const weekday = (key) => {
  const i = new Date(key).getUTCDay()
  return zh() ? '周' + '日一二三四五六'[i] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][i]
}
function go(next = { name: 'list' }) {
  back()
  screen = next
  draw()
  window.scrollTo(0, 0)
}
function detail(id) {
  go({ name: 'detail', id, offset: 0 })
}
function edit(item) {
  go({
    name: 'edit',
    initial: item,
    draft: item ? { ...item } : { id: nt.id(), title: '', tag, created: Date.now() },
  })
  if (!item) focusInput(find('#title'))
}
async function changed(next) {
  await refresh()
  next?.()
  void publish().catch((e) => console.error(e))
}
function mark(item, day, wanted) {
  let wrote = false
  return commit(
    async () => {
      wrote = await setDay(item.id, day, wanted)
    },
    async () => {
      await changed()
      const label = wanted ? tr('已记录', 'Logged') : tr('已撤销', 'Removed')
      await nt.ui.toast(
        wrote
          ? `${label} · ${dateText(day)}`
          : tr('记录已更新，无需重复操作', 'Already up to date'),
      )
    },
  )
}

function applyLocalOrder(sequence) {
  const positions = new Map(sequence.map((item, index) => [item.id, index]))
  items = items.map((item) =>
    positions.has(item.id) ? { ...item, order: positions.get(item.id) } : item,
  )
  list()
}

function moveLocal(id, delta) {
  const sequence = ordered(items)
  const from = sequence.findIndex((item) => item.id === id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= sequence.length) return
  const [moved] = sequence.splice(from, 1)
  sequence.splice(to, 0, moved)
  applyLocalOrder(sequence)
}

async function finishSorting(ids) {
  let wrote = false
  await commit(
    async () => {
      wrote = await reorderItems(ids)
    },
    async () => {
      sorting = false
      await changed()
      await nt.ui.toast(wrote ? tr('顺序已保存', 'Order saved') : tr('顺序没有变化', 'Order unchanged'))
    },
  )
}

function sortRows() {
  return [...app.querySelectorAll('[data-sort-id]')]
}

function insertionIndex(y, id) {
  let index = 0
  for (const row of sortRows()) {
    if (row.dataset.sortId === id) continue
    const rect = row.getBoundingClientRect()
    if (y < rect.top + rect.height / 2) return index
    index++
  }
  return index
}

function markDrop(index, id) {
  const rows = sortRows().filter((row) => row.dataset.sortId !== id)
  for (const [rowIndex, row] of rows.entries()) row.classList.toggle('drop-target', rowIndex === index)
}

function clearDrag() {
  if (drag?.timer !== null) window.clearTimeout(drag.timer)
  document.documentElement.classList.remove('tick-dragging')
  document.removeEventListener('touchmove', preventTouch)
  for (const row of sortRows()) row.classList.remove('is-dragging', 'drop-target')
  drag?.ghost?.remove()
  drag = null
}

function preventTouch(event) {
  if (drag?.active && event.cancelable) event.preventDefault()
}

function startDrag() {
  if (!drag) return
  const rect = drag.row.getBoundingClientRect()
  const ghost = drag.row.cloneNode(true)
  ghost.classList.add('tick-drag-ghost')
  ghost.removeAttribute('data-id')
  ghost.removeAttribute('data-sort-id')
  ghost.style.width = `${rect.width}px`
  ghost.style.height = `${rect.height}px`
  document.body.appendChild(ghost)
  drag.ghost = ghost
  drag.grabX = drag.lastX - rect.left
  drag.grabY = drag.lastY - rect.top
  drag.active = true
  drag.row.classList.add('is-dragging')
  document.documentElement.classList.add('tick-dragging')
  document.addEventListener('touchmove', preventTouch, { passive: false })
  moveGhost()
}

function moveGhost() {
  if (!drag?.ghost) return
  drag.ghost.style.transform = `translate3d(${drag.lastX - drag.grabX}px, ${drag.lastY - drag.grabY}px) scale(1.02)`
  drag.targetIndex = insertionIndex(drag.lastY, drag.id)
  markDrop(drag.targetIndex, drag.id)
}

function endDrag(commitMove) {
  if (!drag) return
  const current = drag
  clearDrag()
  if (!current.active) return
  suppressClick = true
  window.setTimeout(() => {
    suppressClick = false
  }, 400)
  if (!commitMove) return
  const sequence = ordered(items)
  const from = sequence.findIndex((item) => item.id === current.id)
  if (from < 0 || current.targetIndex === undefined) return
  const [moved] = sequence.splice(from, 1)
  sequence.splice(Math.max(0, Math.min(current.targetIndex, sequence.length)), 0, moved)
  applyLocalOrder(sequence)
}

function bindSortDrag() {
  app.addEventListener('pointerdown', (event) => {
    if (!sorting || event.button !== 0 || event.target.closest('button')) return
    const row = event.target.closest('[data-sort-id]')
    if (!row) return
    drag = {
      id: row.dataset.sortId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      row,
      timer: null,
      active: false,
      ghost: null,
      grabX: 0,
      grabY: 0,
      targetIndex: undefined,
    }
    if (event.pointerType === 'mouse') return
    drag.timer = window.setTimeout(() => {
      if (drag && !drag.active) startDrag()
    }, 260)
  })
  window.addEventListener(
    'pointermove',
    (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return
      drag.lastX = event.clientX
      drag.lastY = event.clientY
      if (!drag.active) {
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) <= 9) return
        if (event.pointerType === 'mouse') startDrag()
        else {
          clearDrag()
          return
        }
      }
      event.preventDefault()
      moveGhost()
    },
    { passive: false },
  )
  window.addEventListener('pointerup', (event) => {
    if (drag && event.pointerId === drag.pointerId) endDrag(true)
  })
  window.addEventListener('pointercancel', (event) => {
    if (drag && event.pointerId === drag.pointerId) endDrag(false)
  })
}

function list() {
  if (drag) clearDrag()
  if (!tags().includes(tag)) tag = ''
  const day = today()
  const visible = ordered(items.filter((item) => !tag || tag === item.tag))
  const chips = ['', ...tags()].map((t) => chip(t, t || tr('所有', 'All'), tag === t)).join('')
  const content = visible
    .map((item) => {
      const last = item.dates[0]
      const done = item.dates.includes(day)
      const caption = [
        item.tag,
        last ? tr('上次 ', 'Last ') + dateText(last) : tr('还没记过', 'Not yet'),
      ]
        .filter(Boolean)
        .join(' · ')
      const label = done ? tr('撤销今天', 'Undo today') : tr('记下今天', 'Log today')
      const end = sorting
        ? `<span class="order-actions">
          <button class="square order-button" data-move="-1" aria-label="${tr('上移', 'Move up')} · ${escape(item.title)}">↑</button>
          <button class="square order-button" data-move="1" aria-label="${tr('下移', 'Move down')} · ${escape(item.title)}">↓</button>
        </span>`
        : `<button data-mark="${escape(item.id)}" class="check square" aria-pressed="${done}" aria-label="${label} · ${escape(item.title)}">${done ? '✓' : '+'}</button>`
      return `<nt-row ${sorting ? '' : 'clickable'} data-id="${escape(item.id)}" data-sort-id="${escape(item.id)}" class="${sorting ? 'sortable-row' : ''}">
      ${sorting ? '<span class="drag-handle" aria-hidden="true">☷</span>' : ''}<span class="title">${escape(item.title)}</span>
      <span slot="sub" class="sub">${escape(caption)}</span>
      <div slot="end" class="end">
        ${last ? `<nt-badge color="${done ? 'primary' : 'neutral'}">${since(last, day, zh())}</nt-badge>` : ''}
        ${end}
      </div></nt-row>`
    })
    .join('')
  const sortBar =
    !tag && visible.length
      ? `<div class="sort-bar">${sorting ? `<span class="sort-hint">${tr('长按事项拖动，也可以点箭头调整顺序', 'Long-press and drag, or use the arrows to reorder')}</span>` : ''}${button('reorder', sorting ? tr('完成排序', 'Done') : tr('调整顺序', 'Reorder'), 'tonal')}</div>`
      : ''
  const body = sorting
    ? `<nt-card>${content}</nt-card>`
    : listBody(content, tr('洗头、充电、浇花……先加一件常做的事', 'Add something you do now and then'))
  app.innerHTML = `${tags().length ? `<div class="chips">${chips}</div>` : ''}${sortBar}${body}`
  click('nt-chip', (el) => {
    sorting = false
    tag = el.dataset.value
    list()
  })
  click('[data-id]', (el, e) => {
    if (suppressClick) {
      e.preventDefault()
      return
    }
    if (!sorting) detail(el.dataset.id)
  })
  click('[data-move]', (el, e) => {
    e.stopPropagation()
    moveLocal(el.closest('[data-sort-id]').dataset.sortId, Number(el.dataset.move))
  })
  click('[data-mark]', (el, e) => {
    e.stopPropagation()
    const item = visible.find((r) => r.id === el.dataset.mark)
    if (item) void mark(item, day, !item.dates.includes(day))
  })
  click('#add', () => edit())
  click('#reorder', () => {
    if (!sorting) {
      sorting = true
      list()
      return
    }
    void finishSorting(visible.map((item) => item.id))
  })
}

function calendar(item, day) {
  const [year, month] = day.split('-').map(Number)
  const first = new Date(year, month - 1 + screen.offset, 1)
  const y = first.getFullYear(),
    m = first.getMonth() + 1
  const length = new Date(y, m, 0).getDate()
  const recorded = new Set(item.dates)
  const cells = Array.from({ length }, (_, index) => {
    const date = dateKey(y, m, index + 1)
    return `<button data-day="${date}" aria-label="${date}" aria-pressed="${recorded.has(date)}"${date === day ? ' aria-current="date"' : ''}${date > day ? ' disabled' : ''}>${index + 1}</button>`
  })
  return `<nt-card><div class="calendar">
    <div class="month"><button class="square" id="prev" aria-label="${tr('上个月', 'Previous month')}"><nt-icon name="chevron-left"></nt-icon></button>
      <button id="current">${tr(`${y}年${m}月`, `${y}-${pad(m)}`)}</button>
      <button class="square" id="next" aria-label="${tr('下个月', 'Next month')}"${screen.offset === 0 ? ' disabled' : ''}><nt-icon name="chevron-right"></nt-icon></button></div>
    <div class="grid">${[...tr('日一二三四五六', 'SMTWTFS')].map((d) => `<span>${d}</span>`).join('')}
    ${'<i></i>'.repeat(first.getDay())}${cells.join('')}</div>
  </div></nt-card>`
}
function show(item) {
  back(item.title, () => go())
  const day = today(),
    last = item.dates[0],
    done = item.dates.includes(day)
  const { count, average } = stats(item)
  const recent = item.dates
    .slice(0, 8)
    .map(
      (d) => `<nt-row>${dateText(d)}
    <span slot="sub">${weekday(d)} · ${since(d, day, zh())}</span>
    <button slot="end" class="square" data-remove="${d}" aria-label="${tr('撤销', 'Remove')} ${d}"><nt-icon name="x"></nt-icon></button></nt-row>`,
    )
    .join('')
  app.innerHTML = `<div class="big"><span class="muted">${tr('上次', 'Last')}</span><strong>${since(last, day, zh())}</strong></div>
    <div class="stack">
      ${button('mark', done ? tr('今天已记 · 点一下取消', 'Done today · tap to undo') : tr('今天做了', 'Did it today'), done ? 'tonal' : '')}
      ${button('backfill', tr('补记别的日子', 'Log another day'), 'tonal')}
    </div>
    <nt-card>
      ${item.tag ? row(tr('分类', 'Tag'), escape(item.tag)) : ''}
      ${item.note ? row(tr('备注', 'Note'), escape(item.note)) : ''}
      ${row(tr('最近一次', 'Last'), last ? dateText(last) + ' · ' + weekday(last) : '—')}
      ${row(tr('一共', 'Total'), count + tr(' 次', ''))}
      ${average !== null ? row(tr('平均间隔', 'Average interval'), average + tr(' 天', ' d')) : ''}
    </nt-card>
    ${calendar(item, day)}
    ${recent ? `<nt-card label="${tr('最近记的', 'Recent')}">${recent}</nt-card>` : ''}
    ${editActions()}`
  click('#mark', () => mark(item, day, !done))
  click('#backfill', async () => {
    const date = await nt.ui.pickDate()
    if (date && screen.id === item.id) await mark(item, date, true)
  })
  click('[data-day]', (el) =>
    mark(item, el.dataset.day, el.getAttribute('aria-pressed') !== 'true'),
  )
  click('[data-remove]', (el) => mark(item, el.dataset.remove, false))
  click('#prev', () => {
    screen.offset--
    draw()
  })
  click('#current', () => {
    screen.offset = 0
    draw()
  })
  click('#next', () => {
    screen.offset++
    draw()
  })
  click('#edit', () => edit(item))
  click('#remove', async () => {
    if (
      await nt.ui.confirm(
        tr(`删除“${item.title}”及全部记录？`, `Delete “${item.title}” and its history?`),
      )
    ) {
      await commit(
        () => nt.storage.remove('t:' + item.id),
        () => changed(() => go()),
      )
    }
  })
}
function form({ draft, initial }) {
  const cancel = () => (initial ? detail(initial.id) : go())
  back(initial ? tr('编辑', 'Edit') : tr('添加', 'Add'), cancel)
  app.innerHTML = `${titleField(draft.title, tr('比如，给电动车充电', 'e.g. Charge the scooter'))}
    <label class="field">${tr('备注', 'Note')}<input id="note" maxlength="60" placeholder="${tr('选填', 'Optional')}" value="${escape(draft.note)}"></label>
    <label class="field">${tr('分类', 'Tag')}<input id="tag" maxlength="12" placeholder="${tr('比如，生活', 'e.g. Home')}" value="${escape(draft.tag)}"></label>
    ${
      tags().length
        ? `<div class="tags">${tags()
            .map((t) => chip(t, t, draft.tag === t))
            .join('')}</div>`
        : ''
    }
    <div class="hint">${tr('点列表里的 ＋ 记下今天，点名称查看月历。', 'Tap + to log today or the name to see the calendar.')}</div>
    ${controls()}`
  click('#cancel', cancel)
  listen('#note', 'input', (el) => (draft.note = el.value))
  listen('#tag', 'input', (el) => {
    draft.tag = el.value
    for (const t of app.querySelectorAll('nt-chip'))
      t.toggleAttribute('selected', t.dataset.value === draft.tag.trim())
  })
  click('nt-chip', (el) => {
    const input = find('#tag')
    input.value = el.dataset.value
    input.dispatchEvent(new Event('input'))
  })
  bindTitle(draft, () =>
    commit(
      () => saveItem(draft, initial),
      () => changed(() => detail(draft.id)),
    ),
  )
}
function draw() {
  if (screen.name === 'edit') return form(screen)
  if (screen.name === 'list') return list()
  const item = items.find((r) => r.id === screen.id)
  if (item) show(item)
  else go()
}
function openLink() {
  if (itemLink && items.some((item) => item.id === itemLink)) detail(itemLink)
  else go()
}
bindSortDrag()
nt.on('context', () => {
  if (!loaded) return
  if (itemLink !== nt.context.item) {
    itemLink = nt.context.item
    if (screen.name !== 'edit') openLink()
  } else draw()
})
const refresh = watchPage(
  readItems,
  (rows) => {
    items = rows
    if (!loaded) {
      loaded = true
      itemLink = nt.context.item
      openLink()
    } else if (screen.name !== 'edit') draw()
  },
  loadFailed,
)
