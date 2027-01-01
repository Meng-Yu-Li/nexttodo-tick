import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createLoggedItem,
  estimate,
  grouped,
  normalize,
  ordered,
  reorderItems,
  readItems,
  saveItem,
  setDay,
  setPinned,
  shortcutRows,
  stats,
  summary,
} from '../src/model.js'
import { addDays, today, daysBetween } from '../src/common.js'
import { CARD, SETTINGS, handleCard, makeCard, publish } from '../src/widget.js'

const data = new Map()
let writes = 0,
  card
globalThis.nt = {
  context: { language: 'zh' },
  storage: {
    keys: async () => [...data.keys()],
    get: async (k) => structuredClone(data.get(k)),
    set: async (k, v) => {
      writes++
      data.set(k, v)
    },
  },
  cards: {
    list: async () => (card ? [{ name: CARD, card }] : []),
    set: async (_, v) => {
      writes++
      card = v
    },
  },
}
const item = {
  id: 'a',
  title: '浇花',
  tag: '生活',
  dates: ['2026-01-08', '2026-01-06', '2026-01-01'],
  created: 1,
}
test('local calendar days, clean up duplicate and invalid stored dates', () => {
  assert.equal(daysBetween('2026-03-08', '2026-03-09'), 1)
  assert.equal(today(new Date(2026, 0, 1, 0, 1)), '2026-01-01')
  const saved = normalize(
    { ...item, dates: ['2026-01-06', ...item.dates, null, '2026-02-29', '2026-01-00'] },
    'a',
  )
  assert.deepEqual(saved.dates, item.dates)
  assert.deepEqual(stats(saved), { count: 3, average: 3.5 })
  assert.equal(stats({ dates: [] }).average, null)
  assert.equal(ordered([{ ...item, dates: [], id: 'b' }, item])[0].id, 'a')
  assert.deepEqual(
    ordered([
      { ...item, id: 'a', order: 2 },
      { ...item, id: 'b', order: 0 },
      { ...item, id: 'c' },
    ]).map((row) => row.id),
    ['b', 'a', 'c'],
  )
})
test('only reads t: keys and merges new activity on edit', async () => {
  data.set('t:a', item)
  data.set('other', item)
  const [original] = await readItems()
  assert.equal((await readItems()).length, 1)
  await setDay('a', '2026-01-07', true)
  await saveItem({ ...original, title: '花园', tag: '' }, original)
  assert.deepEqual(data.get('t:a').dates, ['2026-01-08', '2026-01-07', '2026-01-06', '2026-01-01'])
  assert.equal(data.get('t:a').tag, undefined)
  assert.equal(await setDay('a', '2026-01-07', false), true)
  assert.equal(await setDay('a', '2026-01-07', false), false)
  await assert.rejects(setDay('a', '9999-12-31', true))
  data.delete('t:a')
  await assert.rejects(saveItem(original, original))
  assert.equal(data.has('t:a'), false)
})
test('cards default on, escape text, and ignore yesterday, double taps and disabled actions', async () => {
  data.set('t:a', { ...item, title: '<花 & 草>', dates: [] })
  await publish()
  assert.equal(data.has(SETTINGS), false)
  assert.match(card.html, /data-action="add:/)
  assert.match(card.html, /&#60;花 &#38; 草&#62;/)
  const before = writes
  await publish()
  await handleCard({ card: CARD, action: 'add:2000-01-01:a' })
  assert.equal(writes, before)
  const action = { card: CARD, action: 'add:' + today() + ':a' }
  await handleCard(action)
  await handleCard(action)
  assert.equal(writes, before + 1)
  assert.deepEqual(data.get('t:a').dates, [today()])
  assert.equal(summary(await readItems(), today(), true).value, '1/1')
  await setDay('a', today(), false)
  for (const settings of [
    { enabled: true, quick: false },
    { enabled: true, titles: false },
    { enabled: false },
  ]) {
    data.set(SETTINGS, settings)
    await publish()
    if (settings.titles === false) assert.doesNotMatch(JSON.stringify(card), /花/)
    await handleCard(action)
    assert.deepEqual(data.get('t:a').dates, [])
  }
  assert.equal(card, null)
  await publish()
  assert.equal(card, null)
  assert.deepEqual(data.get(SETTINGS), { enabled: false })
})

test('shortcut finds tags, distinguishes already logged items and prevents duplicates', async () => {
  data.clear()
  nt.id = () => 'new'
  const before = writes
  await createLoggedItem('  Walk  ')
  await assert.rejects(createLoggedItem('walk'), /同名/)
  await assert.rejects(createLoggedItem('  '))
  assert.equal(writes, before + 1)
  const [walk] = await readItems()
  assert.equal(walk.title, 'Walk')
  assert.deepEqual(walk.dates, [today()])
  assert.equal(shortcutRows([walk], 'wALK', today(), false).canCreate, false)
  const results = shortcutRows([walk, item], '生活', today(), true)
  assert.deepEqual(
    results.rows.map((r) => r.id),
    ['a'],
  )
  assert.equal(shortcutRows([walk], 'new', today(), false).canCreate, true)
  assert.equal(shortcutRows([walk], '', today(), false).rows[0].done, true)
})

test('manual order persists and new items append after it', async () => {
  data.clear()
  data.set('t:a', { ...item, id: 'a', order: 0 })
  data.set('t:b', { ...item, id: 'b', title: '充电', order: 1 })
  await reorderItems(['a', 'b'], 1, 0)
  assert.equal(data.get('t:a').order, 1)
  assert.equal(data.get('t:b').order, 0)
  nt.id = () => 'c'
  await createLoggedItem('扫地')
  assert.equal(data.get('t:c').order, 2)
  assert.deepEqual(
    ordered(await readItems()).map((row) => row.id),
    ['b', 'a', 'c'],
  )
})

test('group moves preserve other groups and hidden tags in the global order', async () => {
  data.clear()
  const day = today()
  for (const [order, id] of [...'axbycz'].entries()) {
    data.set('t:' + id, {
      id, title: id, order, tag: id === 'y' ? '出行' : '居家',
      pinned: id === 'x', dates: id === 'z' ? [day] : [],
    })
  }
  const ids = ['a', 'b', 'c']
  const before = writes
  assert.equal(await reorderItems(ids, 0, 0, '居家'), false)
  assert.equal(await reorderItems(ids, 0, 3, '居家'), false)
  assert.equal(writes, before)
  assert.equal(await reorderItems(ids, 0, 2, '居家'), true)
  assert.equal(writes, before + 3)
  const all = await readItems()
  const order = (rows) => rows.map((r) => r.id).join('')
  assert.equal(order(ordered(all)), 'bxcyaz')
  assert.equal(order(summary(all, day, true).rows), 'bxcyaz')
  assert.equal(order(shortcutRows(all, '', day, true).rows), 'bxcyaz')
  assert.equal(await reorderItems(ids, 0, 1, '居家'), false)
  await setPinned('c', true)
  assert.equal(await reorderItems(['b', 'c', 'a'], 2, 0, '居家'), false)
  assert.equal(writes, before + 4)
})

test('a no-op on older data keeps activity sorting until the first real move', async () => {
  data.clear()
  data.set('t:a', item)
  data.set('t:b', { ...item, id: 'b', dates: [] })
  data.set('t:c', { ...item, id: 'c', dates: [], pinned: true })
  assert.equal(await reorderItems(['a', 'b'], 0, 0), false)
  assert.equal(data.get('t:a').order, undefined)
  assert.equal(await reorderItems(['a', 'b'], 1, 0), true)
  assert.equal(data.get('t:c').order, 2)
  assert.equal(data.get('t:b').order, 0)
})

test('a later widget day survives hiding titles or disabling quick logging', async () => {
  data.clear()
  const tomorrow = addDays(today(), 1)
  const record = { ...item, dates: [today()] }
  data.set('t:a', record)
  card = makeCard([record], { lang: 'zh', titles: true, quick: true }, tomorrow)
  const before = writes
  await publish()
  assert.equal(writes, before)
  for (const prefs of [{ quick: false }, { titles: false }]) {
    data.set(SETTINGS, prefs)
    await publish()
    assert.equal(card.text.slice(0, 10), tomorrow)
    assert.equal(card.value, '0/1')
    assert.doesNotMatch(card.html, /data-shortcut|data-action="add:/)
    if (prefs.titles === false) assert.doesNotMatch(JSON.stringify(card), /浇花/)
  }
  await publish()
  assert.equal(writes, before + 2)
  data.set(SETTINGS, { enabled: false })
  await publish()
  assert.equal(card, null)
})

test('card has separate detail, shortcut and one-tap targets only where allowed', () => {
  const prefs = { lang: 'zh', titles: true, quick: true }
  const card = makeCard([item], prefs, '2026-01-10')
  assert.match(card.html, /data-shortcut="log"/)
  assert.match(card.html, /data-open="tick" data-item="a"/)
  assert.match(card.html, /data-action="add:2026-01-10:a"/)
  for (const option of [{ quick: false }, { titles: false }]) {
    const limited = makeCard([item], { ...prefs, ...option }, '2026-01-10')
    assert.doesNotMatch(limited.html, /data-shortcut|data-action="add:/)
  }
})

test('pinned items group on the list and the pace estimate stays a hint', async () => {
  assert.equal(addDays('2026-01-31', 1), '2026-02-01')
  assert.equal(addDays('2024-02-28', 1), '2024-02-29')
  const cleaned = normalize({ ...item, pinned: true }, 'a')
  assert.equal(cleaned.pinned, true)
  assert.equal(normalize({ ...item, pinned: false }, 'a').pinned, undefined)
  assert.deepEqual(estimate(item, '2026-01-10'), { date: '2026-01-12', left: 2 })
  assert.deepEqual(estimate(item, '2026-01-15'), { date: '2026-01-12', left: -3 })
  assert.equal(estimate({ ...item, dates: ['2026-01-08'] }, '2026-01-10'), null)
  assert.equal(estimate({ ...item, dates: [] }, '2026-01-10'), null)

  const fresh = { ...item, id: 'b', title: '充电', dates: ['2026-01-05'], created: 2 }
  const doneToday = { ...item, id: 'c', title: '洗头', dates: ['2026-01-10'], created: 3 }
  const pinned = { ...item, id: 'd', title: '浇花', pinned: true }
  const groups = grouped([item, fresh, doneToday, pinned], '2026-01-10')
  assert.deepEqual(
    groups.map((group) => [group.name, group.items.map((row) => row.id)]),
    [
      ['pinned', ['d']],
      ['log', ['a', 'b']],
      ['done', ['c']],
    ],
  )
  const manual = grouped(
    [
      { ...item, id: 'a', order: 1 },
      { ...fresh, id: 'b', order: 0 },
    ],
    '2026-01-10',
  )
  assert.deepEqual(manual[0].items.map((row) => row.id), ['b', 'a'])

  data.clear()
  data.set('t:a', item)
  assert.equal(await setPinned('a', true), true)
  assert.equal(data.get('t:a').pinned, true)
  assert.equal(await setPinned('a', true), false)
  assert.equal(await setPinned('a', false), true)
  assert.equal(data.get('t:a').pinned, undefined)
  assert.equal(await setPinned('missing', true), false)
})
