import { dateKey, daysBetween, escape, pad, today, tr, watchPage, zh } from './common.js'
import {
  estimate,
  grouped,
  readItems,
  reorderItems,
  saveItem,
  setDay,
  setPinned,
  since,
  stateOf,
  stats,
} from './model.js'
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

function dragRows(group) {
  return [...app.querySelectorAll(`[data-sort-id][data-group="${group}"]`)]
}

function insertionIndex(y, id, group) {
  let index = 0
  for (const row of dragRows(group)) {
    if (row.dataset.sortId === id) continue
    const rect = row.getBoundingClientRect()
    if (y < rect.top + rect.height / 2) return index
    index++
  }
  return index
}

function markDrop(index, id, group) {
  const rows = dragRows(group).filter((row) => row.dataset.sortId !== id)
  for (const [rowIndex, row] of rows.entries()) {
    row.classList.toggle('drop-target', index < rows.length && rowIndex === index)
    row.classList.toggle('drop-after', index >= rows.length && rowIndex === rows.length - 1)
  }
}

function clearDrag() {
  window.clearTimeout(drag?.timer)
  document.documentElement.classList.remove('tick-dragging')
  for (const row of app.querySelectorAll('[data-sort-id]')) {
    row.classList.remove('is-dragging', 'drop-target', 'drop-after')
  }
  drag = null
}

function preventTouch(event) {
  if (drag?.active && event.cancelable) event.preventDefault()
}

function startDrag() {
  if (!drag) return
  drag.active = true
  drag.row.classList.add('is-dragging')
  document.documentElement.classList.add('tick-dragging')
}

function updateDrop() {
  if (!drag?.active) return
  drag.targetIndex = insertionIndex(drag.lastY, drag.id, drag.group)
  markDrop(drag.targetIndex === drag.from ? -1 : drag.targetIndex, drag.id, drag.group)
}

async function persistOrder(ids, from, to) {
  if (from === to) return
  let wrote = false
  await commit(
    async () => {
      wrote = await reorderItems(ids, from, to, tag)
    },
    async () => {
      if (wrote) await changed()
      else await refresh()
      await nt.ui.toast(wrote ? tr('顺序已保存', 'Order saved') : tr('列表已变化，请重试', 'List changed. Try again.'))
    },
  )
}

function endDrag(commitMove) {
  if (!drag) return
  const current = drag
  clearDrag()
  if (!current.active) return
  suppressClick = true
  if (commitMove && current.targetIndex !== undefined)
    void persistOrder(current.ids, current.from, current.targetIndex)
}

function bindSortDrag() {
  // Register before the gesture starts. A quick swipe still scrolls normally.
  app.addEventListener('touchmove', preventTouch, { passive: false })
  app.addEventListener('contextmenu', (event) => {
    if (drag && drag.row.contains(event.target) && drag.timer !== null) event.preventDefault()
  })
  window.addEventListener('blur', () => endDrag(false))
  app.addEventListener('pointerdown', (event) => {
    if (drag) endDrag(false)
    if (!event.isPrimary || event.button !== 0) return
    suppressClick = false
    if (event.target.closest('button')) return
    const row = event.target.closest('[data-sort-id]')
    if (!row || !row.dataset.group) return
    const rows = dragRows(row.dataset.group)
    if (rows.length < 2) return
    drag = {
      ids: rows.map((el) => el.dataset.sortId),
      from: rows.indexOf(row),
      id: row.dataset.sortId,
      group: row.dataset.group,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastY: event.clientY,
      row,
      timer: null,
      active: false,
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
      updateDrop()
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

const groupLabel = (name) =>
  ({
    pinned: tr('已置顶', 'Pinned'),
    log: tr('仅记录', 'Log only'),
    done: tr('已完成', 'Done today'),
  })[name]

function rowHtml(item, day, group) {
  const last = item.dates[0]
  const done = item.dates.includes(day)
  const caption = [
    item.tag,
    last ? tr('上次 ', 'Last ') + dateText(last) : tr('还没记过', 'Not yet'),
  ]
    .filter(Boolean)
    .join(' · ')
  const label = done ? tr('撤销今天', 'Undo today') : tr('记下今天', 'Log today')
  return `<nt-row clickable data-id="${escape(item.id)}" data-sort-id="${escape(item.id)}" data-group="${group}" class="sortable-row">
      <span class="title">${escape(item.title)}</span>
      <span slot="sub" class="sub">${escape(caption)}</span>
      <div slot="end" class="end">
        ${last ? `<nt-badge color="${done ? 'primary' : 'neutral'}">${since(last, day, zh())}</nt-badge>` : ''}
        <button data-mark="${escape(item.id)}" class="check square" aria-pressed="${done}" aria-label="${label} · ${escape(item.title)}">${done ? '✓' : '+'}</button>
      </div></nt-row>`
}

function list() {
  if (drag) clearDrag()
  if (!tags().includes(tag)) tag = ''
  const day = today()
  const visible = items.filter((item) => !tag || tag === item.tag)
  const chips = ['', ...tags()].map((t) => chip(t, t || tr('所有', 'All'), tag === t)).join('')
  const groups = grouped(visible, day)
  const sections = groups
    .map(
      (group) =>
        `<nt-card label="${groupLabel(group.name)}">${group.items
          .map((item) => rowHtml(item, day, group.name))
          .join('')}</nt-card>`,
    )
    .join('')
  const hint = groups.some((group) => group.items.length > 1)
    ? `<div class="hint drag-hint">${tr('长按事项拖动，可调整同一组内的顺序', 'Long-press and drag to reorder within a group')}</div>`
    : ''
  const body = visible.length
    ? `${sections}<div class="add-wrap">${button('add', tr('添加', 'Add'))}</div>${hint}`
    : listBody(
        '',
        items.length
          ? tr('这一栏还没有', 'Nothing here yet')
          : tr('洗头、充电、浇花……先加一件常做的事', 'Add something you do now and then'),
      )
  app.innerHTML = `${tags().length ? `<div class="chips">${chips}</div>` : ''}${body}`
  click('nt-chip', (el) => {
    tag = el.dataset.value
    list()
  })
  click('[data-id]', (el, e) => {
    if (suppressClick && e.detail) {
      e.preventDefault()
      return
    }
    detail(el.dataset.id)
  })
  click('[data-mark]', (el, e) => {
    e.stopPropagation()
    const item = items.find((r) => r.id === el.dataset.mark)
    if (item) void mark(item, day, !item.dates.includes(day))
  })
  click('#add', () => edit())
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
  const group = stateOf(item, day)
  const peers = grouped(items.filter((r) => !tag || r.tag === tag), day)
    .find((g) => g.name === group)?.items.map((r) => r.id) ?? []
  const position = peers.indexOf(item.id)
  const moveFocus = document.activeElement?.closest('[data-move]')?.dataset.move
  const moves = position >= 0 && peers.length > 1
    ? `<div class="actions" role="group" aria-label="${groupLabel(group)}">
        <nt-button variant="tonal" data-move="-1" ${position === 0 ? 'disabled' : ''}>${tr('组内上移', 'Move up')}</nt-button>
        <nt-button variant="tonal" data-move="1" ${position === peers.length - 1 ? 'disabled' : ''}>${tr('组内下移', 'Move down')}</nt-button>
      </div>`
    : ''
  const hint = estimate(item, day)
  const hintText = hint
    ? `${dateText(hint.date)} · ${
        hint.left > 0
          ? tr(`大约还有 ${hint.left} 天`, `about ${hint.left} d away`)
          : hint.left === 0
            ? tr('大概就是今天', 'about today')
            : tr(`大概已过 ${-hint.left} 天`, `about ${-hint.left} d past`)
      }`
    : ''
  const recent = item.dates
    .slice(0, 8)
    .map((d, index) => {
      const older = item.dates[index + 1]
      const gap = older ? daysBetween(older, d) : null
      const sub = [weekday(d), since(d, day, zh()), gap ? tr(`间隔 ${gap} 天`, `${gap} d gap`) : '']
        .filter(Boolean)
        .join(' · ')
      return `<nt-row>${dateText(d)}
    <span slot="sub">${sub}</span>
    <button slot="end" class="square" data-remove="${d}" aria-label="${tr('撤销', 'Remove')} ${d}"><nt-icon name="x"></nt-icon></button></nt-row>`
    })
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
      ${hintText ? `<nt-row><span class="forecast">
        <span class="label">${tr('按平均间隔预测', 'Average interval forecast')}</span>
        <span>${escape(hintText)}</span>
      </span></nt-row>` : ''}
      ${row(tr('置顶', 'Pin to top'), `<nt-switch id="pin"${item.pinned ? ' checked' : ''}></nt-switch>`)}
    </nt-card>
    ${calendar(item, day)}
    ${recent ? `<nt-card label="${tr('最近记的', 'Recent')}">${recent}</nt-card>` : ''}
    ${moves}${editActions()}`
  click('[data-move]', (el) => {
    if (!el.hasAttribute('disabled')) void persistOrder(peers, position, position + Number(el.dataset.move))
  })
  if (moveFocus) {
    const target = find(`[data-move="${moveFocus}"]:not([disabled])`) ?? find('[data-move]:not([disabled])')
    target?.focus({ preventScroll: true })
  }
  click('#mark', () => mark(item, day, !done))
  listen('#pin', 'change', (el) => {
    const wanted = el.checked ?? !item.pinned
    void commit(
      () => setPinned(item.id, wanted),
      async () => {
        await changed()
        await nt.ui.toast(wanted ? tr('已置顶', 'Pinned') : tr('已取消置顶', 'Unpinned'))
      },
    )
  })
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
