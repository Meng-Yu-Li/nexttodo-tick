import { tr } from './common.js'
import { quickLog } from './model.js'
import { preferences, publish, SETTINGS } from './widget.js'
import { app, row, listen, loadFailed } from './view.js'

let writing = false
let version = 0
async function render() {
  if (writing) return
  const current = ++version
  const data = await preferences()
  if (current !== version || writing) return
  const toggle = (key, label) =>
    row(label, `<nt-switch data-key="${key}"${data[key] ? ' checked' : ''}></nt-switch>`)
  app.innerHTML = `<nt-card>
    ${toggle('enabled', tr('启用桌面小组件', 'Enable widget'))}
    ${data.enabled ? toggle('titles', tr('显示名称', 'Show titles')) : ''}
    ${data.enabled && data.titles && quickLog ? toggle('quick', tr('允许在小组件中记下今天', 'Allow logging from the widget')) : ''}
    </nt-card>
    <div class="hint">${tr('卡片随账号同步，桌面和有权读取卡片的插件都可能看到卡片内容。隐藏名称后只显示汇总。', 'Cards sync across devices and can be read by authorized plugins. Hide titles to share only the summary.')}</div>`
  listen('nt-switch', 'change', async (el) => {
    if (writing) return
    writing = true
    app.setAttribute('aria-busy', 'true')
    try {
      const latest = await preferences()
      latest[el.dataset.key] = el.checked ?? !data[el.dataset.key]
      latest.lang = nt.context.language
      await nt.storage.set(SETTINGS, latest)
      await publish()
    } catch (e) {
      await nt.ui.toast(e.message)
    } finally {
      writing = false
      app.removeAttribute('aria-busy')
      void render().catch(loadFailed)
    }
  })
}
for (const event of ['data', 'context']) nt.on(event, () => void render().catch(loadFailed))
void render().catch(loadFailed)
