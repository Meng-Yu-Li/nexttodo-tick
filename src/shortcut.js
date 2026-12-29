import { escape, today, tr, watchPage, zh } from './common.js'
import { readItems, setDay, shortcutRows, createLoggedItem } from './model.js'
import { app, button, click, commit, find, focusInput } from './view.js'
import { publish } from './widget.js'

app.innerHTML = `<label class="field"><span id="prompt"></span>
  <input id="query" type="search" maxlength="40" autocomplete="off"></label>
  <div id="matches" aria-live="polite"></div>`
const query = find('#query')
const matches = find('#matches')
let items

function render() {
  find('#prompt').textContent = tr('查找事项或新建', 'Find or create an item')
  query.placeholder = tr('名称或分类', 'Name or tag')
  if (!items) return
  const day = today()
  const { rows, canCreate } = shortcutRows(items, query.value, day, zh())
  const content = rows
    .map(
      ({ id, title, tag, caption, done }) =>
        `<nt-row${done ? '' : ` clickable data-log="${escape(id)}"`}>
      <span class="title">${escape(title)}</span>
      <span slot="sub" class="sub">${escape([tag, caption].filter(Boolean).join(' · '))}</span>
      <span slot="end">${done ? tr('已记', 'Logged') : tr('记下', 'Log')}</span>
    </nt-row>`,
    )
    .join('')
  matches.innerHTML =
    (canCreate
      ? `<div class="stack">${button('create', tr('新建并记下今天', 'Create and log today'))}</div>`
      : '') + (content ? `<nt-card>${content}</nt-card>` : '')
  click('[data-log]', (el) => log(el.dataset.log, day))
  click('#create', () => log(null, day))
}

function log(id, day) {
  const name = query.value.trim()
  return commit(
    async () => {
      if (day !== today()) {
        render()
        throw Error(tr('日期已变化，请重新选择', 'The day changed. Choose again.'))
      }
      if (id === null) await createLoggedItem(name)
      else if (!(await setDay(id, day, true))) {
        throw Error(tr('已记录或已被删除', 'Already logged or removed'))
      }
    },
    async () => {
      // Android may stop this window immediately, with no background page running.
      try {
        await publish()
      } catch {
        await nt.ui.toast(tr('已记录，卡片稍后刷新', 'Logged. Widget will refresh later.'))
      }
      await nt.ui.close()
    },
  )
}

query.addEventListener('input', render)
nt.on('context', render)
render()
focusInput(query)
watchPage(
  readItems,
  (rows) => {
    items = rows
    render()
  },
  (error) => {
    matches.innerHTML = `<div class="hint">${escape(error.message)}</div>
    <div class="stack">${button('retry', tr('重新加载', 'Reload'))}</div>`
    click('#retry', () => location.reload())
  },
)
