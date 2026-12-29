import { tr, escape } from './common.js'
import './page.css'

export const app = document.querySelector('#app')
export const find = (selector) => app.querySelector(selector)
export const listen = (selector, event, run) => {
  for (const el of app.querySelectorAll(selector)) {
    el.addEventListener(event, (e) => run(el, e))
  }
}
export const click = (selector, run) => listen(selector, 'click', run)
export const button = (id, label, variant = '') =>
  `<nt-button id="${id}" ${variant ? 'variant="' + variant + '"' : ''}>${label}</nt-button>`
export const row = (label, value) =>
  `<nt-row><span class="label">${label}</span><span class="value" slot="end">${value}</span></nt-row>`
export const chip = (value, label, selected) =>
  `<nt-chip data-value="${escape(value)}"${selected ? ' selected' : ''}>${escape(label)}</nt-chip>`
export const controls = () =>
  `<div class="actions">${button('cancel', tr('取消', 'Cancel'), 'text')}${button('save', tr('保存', 'Save'))}</div>`
export const editActions = () =>
  `<div class="actions">${button('edit', tr('编辑', 'Edit'), 'tonal')}${button('remove', tr('删除', 'Delete'), 'danger')}</div>`
export function listBody(content, empty) {
  return `${content ? `<nt-card>${content}</nt-card>` : `<nt-empty icon="clock">${empty}</nt-empty>`}
    <div class="add-wrap">${button('add', tr('添加', 'Add'))}</div>`
}

let off
let backTitle
export function back(title, callback) {
  if (off && backTitle === title) return
  off?.()
  off = null
  backTitle = title
  if (callback)
    off = nt.ui.onBack(
      () => {
        off = null
        callback()
      },
      { title },
    )
}
export function loadFailed(error) {
  if (app.childElementCount) return void nt.ui.toast(error.message)
  app.innerHTML = `<nt-empty icon="clock">${escape(error.message)}</nt-empty>
    <div class="add-wrap">${button('reload', tr('重新加载', 'Reload'))}</div>`
  click('#reload', () => location.reload())
}

let saving = false
export async function commit(write, after) {
  if (saving) return
  saving = true
  app.setAttribute('aria-busy', 'true')
  try {
    try {
      await write()
    } catch (e) {
      await nt.ui.toast(tr('未能保存。', 'Could not save. ') + e.message)
      return
    }
    await after()
  } finally {
    saving = false
    app.removeAttribute('aria-busy')
  }
}

export function focusInput(input) {
  input.focus()
  void nt.ui.showKeyboard?.().catch(() => {})
}

export function titleField(title, placeholder) {
  return `<label class="field">${tr('名称', 'Name')}<input id="title" maxlength="40" placeholder="${placeholder}" value="${escape(title)}"></label>`
}
export function bindTitle(draft, save) {
  listen('#title', 'input', (el) => (draft.title = el.value))
  click('#save', () => {
    if (!draft.title.trim()) {
      find('#title').focus()
      return nt.ui.toast(tr('先给它起个名字', 'Give it a name first'))
    }
    void save()
  })
  listen('input', 'keydown', (_, e) => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) find('#save').click()
  })
}
