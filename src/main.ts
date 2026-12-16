import "./style.css";
import {
  daysAgo,
  daysInMonth,
  loadTracked,
  newTracked,
  parseKey,
  removeTracked,
  saveTracked,
  sortTracked,
  statsOf,
  todayKey,
  weekdayOf,
  type Tracked,
} from "./core";

const app = document.querySelector<HTMLElement>("#app")!;
const zh = () => nt.context.language === "zh";
const t = (zhText: string, enText: string) => (zh() ? zhText : enText);

type View =
  | { name: "list" }
  | { name: "detail"; id: string }
  | { name: "edit"; item: Tracked; isNew: boolean };

let items: Tracked[] = [];
let filter: string | null = null;
let view: View = { name: "list" };
/** 详情里的日历翻到哪个月，-1 表示当月。 */
let calendarShift = 0;

const esc = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const WEEK: [string, string][] = [
  ["周日", "Sun"],
  ["周一", "Mon"],
  ["周二", "Tue"],
  ["周三", "Wed"],
  ["周四", "Thu"],
  ["周五", "Fri"],
  ["周六", "Sat"],
];
const WEEK_HEAD: [string, string][] = [
  ["日", "S"],
  ["一", "M"],
  ["二", "T"],
  ["三", "W"],
  ["四", "T"],
  ["五", "F"],
  ["六", "S"],
];

const CHECK_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
const PLUS_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>`;
const CLOCK_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/></svg>`;

/** “今天”“昨天”“4 天前”“2026年9月28日”。 */
function agoText(key: string): string {
  const days = daysAgo(key);
  if (days <= 0) return t("今天", "today");
  if (days === 1) return t("昨天", "yesterday");
  if (days < 30) return zh() ? `${days} 天前` : `${days} d ago`;
  return dateText(key);
}

/** 历史行里永远写相对天数，免得和左边的日期重复。 */
function agoShort(key: string): string {
  const days = daysAgo(key);
  if (days <= 0) return t("今天", "today");
  if (days === 1) return t("昨天", "yesterday");
  return zh() ? `${days} 天前` : `${days} d ago`;
}

/** 列表第二行用：永远带年份，“2026年12月15日”。 */
function fullDateText(key: string): string {
  const { y, m, d } = parseKey(key);
  if (!zh()) return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return `${y}年${m}月${d}日`;
}

/** “2026年9月28日” / “Sep 28”。 */
function dateText(key: string): string {
  const { y, m, d } = parseKey(key);
  if (!zh()) return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return y === new Date().getFullYear() ? `${m}月${d}日` : `${y}年${m}月${d}日`;
}

function render() {
  if (view.name === "list") renderList();
  else if (view.name === "detail") renderDetail(view.id);
  else renderEdit(view.item, view.isNew);
}

function go(next: View) {
  view = next;
  calendarShift = 0;
  render();
  window.scrollTo(0, 0);
}

/**
 * 在某一天记一笔；`mode: "add"` 只补不撤，已经记过就说一声。
 * 今天点一下再点一下是来回的，别的日子点日历或历史里的 × 会撤掉。
 */
async function markDay(item: Tracked, key: string, mode: "toggle" | "add" = "toggle"): Promise<void> {
  if (key > todayKey()) {
    await nt.ui.toast(t("还没到那天呢", "That day hasn't come yet"));
    return;
  }
  const had = item.dates.includes(key);
  if (had && mode === "add") {
    await nt.ui.toast(t(`这天记过了：${dateText(key)}`, `Already logged: ${dateText(key)}`));
    return;
  }
  const before = item.dates.slice();
  item.dates = had ? before.filter((d) => d !== key) : [...before, key].sort().reverse();
  try {
    await saveTracked(item);
  } catch (error) {
    item.dates = before;
    await nt.ui.toast(t(`没存上：${(error as Error).message}`, `Couldn't save: ${(error as Error).message}`));
    return;
  }
  items = items.map((each) => (each.id === item.id ? item : each));
  await nt.ui.toast(
    had ? t(`撤掉了 ${dateText(key)}`, `Removed ${dateText(key)}`) : t(`记下了 ${dateText(key)}`, `Logged ${dateText(key)}`),
  );
  render();
}

/** 补记：挑一天补上，通常是想起点忘了记的那几天。 */
async function addOtherDay(item: Tracked): Promise<void> {
  const key = await nt.ui.pickDate();
  if (!key) return;
  await markDay(item, key, "add");
}

const toggleToday = (item: Tracked) => markDay(item, todayKey(), "toggle");

/* ---------- 列表 ---------- */

function renderList() {
  const tags = [...new Set(items.map((item) => item.tag).filter((tag): tag is string => Boolean(tag)))];
  const chips = [
    `<button class="chip${filter === null ? " on" : ""}" data-tag="">${t("所有", "All")}</button>`,
    ...tags.map(
      (tag) => `<button class="chip${filter === tag ? " on" : ""}" data-tag="${esc(tag)}">${esc(tag)}</button>`,
    ),
  ].join("");

  const shown = sortTracked(filter ? items.filter((item) => item.tag === filter) : items);
  const cards = shown
    .map((item) => {
      const last = item.dates[0];
      const done = last === todayKey();
      const lastLine = last
        ? zh()
          ? `上次 ${fullDateText(last)}`
          : `Last ${fullDateText(last)}`
        : t("还没记过", "not yet");
      const sub = [item.tag, lastLine].filter(Boolean).join(" · ");
      return `<div class="card" data-id="${item.id}">
        <span class="meta">
          <span class="title">${esc(item.title)}</span>
          <span class="sub">${esc(sub)}</span>
        </span>
        <span class="badge${last ? (daysAgo(last) === 0 ? " now" : "") : " none"}">${last ? esc(agoText(last)) : "—"}</span>
        <button class="check${done ? " done" : ""}" data-check="${item.id}" aria-label="${t("记下今天", "Mark today")}">${done ? CHECK_ICON : PLUS_ICON}</button>
      </div>`;
    })
    .join("");

  app.innerHTML = `<div class="page">
    ${tags.length ? `<div class="chips">${chips}</div>` : ""}
    <div class="cards">${cards}</div>
    ${
      items.length === 0
        ? `<div class="empty">${CLOCK_ICON}<span>${t("洗头、充电、浇花……先加一件常做的事", "Add something you do now and then")}</span></div>`
        : ""
    }
    <div class="add-wrap"><button class="add-big" id="add">${t("添加", "Add")}</button></div>
  </div>`;

  app.querySelectorAll<HTMLElement>(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      filter = chip.dataset.tag || null;
      render();
    });
  });
  app.querySelectorAll<HTMLElement>(".card").forEach((card) => {
    card.addEventListener("click", () => go({ name: "detail", id: card.dataset.id! }));
  });
  app.querySelectorAll<HTMLElement>("[data-check]").forEach((button) => {
    button.addEventListener("click", (click) => {
      click.stopPropagation();
      const item = items.find((each) => each.id === button.dataset.check);
      if (item) void toggleToday(item);
    });
  });
  app.querySelector("#add")?.addEventListener("click", () => go({ name: "edit", item: newTracked(), isNew: true }));
}

/* ---------- 详情 ---------- */

function monthTitle(year: number, month: number): string {
  return zh() ? `${year}年${month}月` : `${year}-${String(month).padStart(2, "0")}`;
}

function calendarHtml(item: Tracked): string {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth() + calendarShift, 1);
  const year = base.getFullYear();
  const month = base.getMonth() + 1;
  const done = daysInMonth(item, year, month);
  const first = new Date(year, month - 1, 1).getDay();
  const total = new Date(year, month, 0).getDate();
  const todayNumber = calendarShift === 0 ? now.getDate() : -1;

  const cells: string[] = [];
  for (let i = 0; i < first; i++) cells.push(`<span class="cell blank"></span>`);
  for (let day = 1; day <= total; day++) {
    const classes = ["cell"];
    if (done.has(day)) classes.push("done");
    if (day === todayNumber) classes.push("today");
    const key = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    cells.push(`<span class="${classes.join(" ")}" data-day="${key}">${day}</span>`);
  }

  return `<div class="calendar">
    <div class="cal-head">
      <button class="cal-step" id="cal-prev" aria-label="${t("上个月", "Previous month")}">‹</button>
      <span class="cal-month">${monthTitle(year, month)}</span>
      <button class="cal-step" id="cal-next" aria-label="${t("下个月", "Next month")}">›</button>
    </div>
    <div class="cal-week">${WEEK_HEAD.map(([zhName, enName]) => `<span>${zh() ? zhName : enName}</span>`).join("")}</div>
    <div class="cal-grid">${cells.join("")}</div>
  </div>`;
}

function renderDetail(id: string) {
  const item = items.find((each) => each.id === id);
  if (!item) return go({ name: "list" });

  const last = item.dates[0];
  const days = last ? daysAgo(last) : null;
  const stats = statsOf(item);
  const doneToday = last === todayKey();

  const rows: [string, string][] = [];
  if (item.tag) rows.push([t("分类", "Tag"), item.tag]);
  if (item.note) rows.push([t("备注", "Note"), item.note]);
  rows.push([t("最近一次", "Last"), last ? `${dateText(last)} · ${t(...WEEK[weekdayOf(last)])}` : t("还没记过", "Never")]);
  rows.push([t("一共", "Times"), zh() ? `${stats.count} 次` : `${stats.count}`]);
  if (stats.average !== null) {
    const avg = Math.round(stats.average * 10) / 10;
    rows.push([t("平均间隔", "Every"), zh() ? `${avg} 天` : `${avg} d`]);
  }

  const recent = item.dates.slice(0, 8);

  const bigNum =
    days === 0 ? t("今天", "today") : days === 1 ? t("昨天", "yesterday") : String(Math.abs(days ?? 0));
  const big = `<div class="big">
    <span class="label">${last ? t("上次", "Last") : t("还没记过", "Never yet")}</span>
    ${last ? `<span class="line"><span class="num${days !== null && days > 1 ? "" : " word"}">${bigNum}</span>${
      days !== null && days > 1 ? `<span class="unit">${t("天前", "days ago")}</span>` : ""
    }</span>` : ""}
  </div>`;

  app.innerHTML = `<div class="page">
    <div class="bar">
      <button class="back" id="back">‹ ${t("返回", "Back")}</button>
    </div>
    <div class="hero">
      <h1>${esc(item.title)}</h1>
      <span class="sub">${esc(item.tag || "")}</span>
    </div>
    ${big}
    <button class="btn ${doneToday ? "tonal" : "primary"} save" id="mark">${
      doneToday ? t("今天已记 · 点一下取消", "Done today · tap to undo") : t("今天做了", "Did it today")
    }</button>
    <button class="btn mini" id="backfill">${t("补记别的日子", "Log another day")}</button>
    <div class="info">
      ${rows.map(([name, value]) => `<div class="info-row"><span>${name}</span><span>${esc(value)}</span></div>`).join("")}
    </div>
    ${calendarHtml(item)}
    ${
      recent.length
        ? `<div class="section-title">${t("最近记的", "Recent")}</div>
           <div class="history">${recent
             .map(
               (key) =>
                 `<div class="h-row"><span class="h-date">${esc(dateText(key))}</span><span class="h-week">${t(...WEEK[weekdayOf(key)])}</span><span class="h-ago">${esc(agoShort(key))}</span><button class="h-del" data-undo="${key}" aria-label="${t("撤掉这天", "Remove this day")}">×</button></div>`,
             )
             .join("")}</div>`
        : ""
    }
    <div class="actions">
      <button class="btn tonal" id="edit">${t("编辑", "Edit")}</button>
      <button class="btn danger" id="remove">${t("删除", "Delete")}</button>
    </div>
  </div>`;

  app.querySelector("#back")?.addEventListener("click", () => go({ name: "list" }));
  app.querySelector("#mark")?.addEventListener("click", () => void toggleToday(item));
  app.querySelector("#backfill")?.addEventListener("click", () => void addOtherDay(item));
  app.querySelectorAll<HTMLElement>(".cal-grid [data-day]").forEach((cell) => {
    cell.addEventListener("click", () => {
      const key = cell.dataset.day!;
      void markDay(item, key, cell.classList.contains("done") ? "toggle" : "add");
    });
  });
  app.querySelectorAll<HTMLElement>("[data-undo]").forEach((button) => {
    button.addEventListener("click", () => void markDay(item, button.dataset.undo!, "toggle"));
  });
  app.querySelector("#cal-prev")?.addEventListener("click", () => {
    calendarShift -= 1;
    render();
  });
  app.querySelector("#cal-next")?.addEventListener("click", () => {
    calendarShift += 1;
    render();
  });
  app.querySelector("#edit")?.addEventListener("click", () => go({ name: "edit", item: { ...item }, isNew: false }));
  app.querySelector("#remove")?.addEventListener("click", async () => {
    if (!(await nt.ui.confirm(t(`删除“${item.title}”？记录也一起没了。`, `Delete “${item.title}” and its history?`)))) return;
    await removeTracked(item.id);
    items = items.filter((each) => each.id !== item.id);
    go({ name: "list" });
  });
}

/* ---------- 添加 / 编辑 ---------- */

function renderEdit(item: Tracked, isNew: boolean) {
  const knownTags = [...new Set(items.map((each) => each.tag).filter((tag): tag is string => Boolean(tag)))];

  app.innerHTML = `<div class="page">
    <div class="bar">
      <button class="back" id="cancel">‹ ${t("取消", "Cancel")}</button>
      <span class="sub">${isNew ? t("添加", "Add") : t("编辑", "Edit")}</span>
    </div>
    <div class="form">
      <div class="field">
        <div class="row"><span class="flabel">${t("名称", "Name")}</span><input class="text" id="title" placeholder="${t("比如 电动车充电", "e.g. charge the scooter")}" value="${esc(item.title)}" maxlength="40" /></div>
        <div class="row"><span class="flabel">${t("备注", "Note")}</span><input class="text" id="note" placeholder="${t("可空着", "optional")}" value="${esc(item.note ?? "")}" maxlength="60" /></div>
      </div>
      <div class="field">
        <div class="row"><span class="flabel">${t("分类", "Tag")}</span><input class="text" id="tag" placeholder="${t("比如 生活", "e.g. life")}" value="${esc(item.tag ?? "")}" maxlength="12" /></div>
        ${
          knownTags.length
            ? `<div class="tag-row">${knownTags
                .map((tag) => `<button class="tag-pick" data-tag="${esc(tag)}">${esc(tag)}</button>`)
                .join("")}</div>`
            : ""
        }
      </div>
      <div class="hint">${t("加好后，列表上点一下 ＋ 就记下今天做过；想知道哪天做的，点进去看日历。", "Tap ＋ in the list to mark today; open it to see the calendar.")}</div>
      <button class="btn primary save" id="save">${t("保存", "Save")}</button>
    </div>
  </div>`;

  const title = app.querySelector<HTMLInputElement>("#title")!;
  const note = app.querySelector<HTMLInputElement>("#note")!;
  const tag = app.querySelector<HTMLInputElement>("#tag")!;
  title.addEventListener("input", () => (item.title = title.value));
  note.addEventListener("input", () => (item.note = note.value.trim() || undefined));
  tag.addEventListener("input", () => (item.tag = tag.value.trim() || undefined));

  app.querySelector("#cancel")?.addEventListener("click", () => {
    go(isNew ? { name: "list" } : { name: "detail", id: item.id });
  });
  app.querySelectorAll<HTMLElement>(".tag-pick").forEach((chip) => {
    chip.addEventListener("click", () => {
      tag.value = chip.dataset.tag ?? "";
      item.tag = tag.value || undefined;
    });
  });
  app.querySelector("#save")?.addEventListener("click", async () => {
    const name = title.value.trim();
    if (!name) {
      await nt.ui.toast(t("先给它起个名字", "Give it a name first"));
      title.focus();
      return;
    }
    item.title = name;
    try {
      await saveTracked(item);
    } catch (error) {
      await nt.ui.toast(t(`没存上：${(error as Error).message}`, `Couldn't save: ${(error as Error).message}`));
      return;
    }
    items = [...items.filter((each) => each.id !== item.id), item];
    go({ name: "detail", id: item.id });
  });
}

/* ---------- 起 ---------- */

async function start() {
  items = await loadTracked();
  render();
  nt.on("context", () => render());
  // 过了零点，“今天”“昨天”都要重算。
  const tick = () => {
    render();
    const now = new Date();
    setTimeout(tick, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime() + 1000);
  };
  const now = new Date();
  setTimeout(tick, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime() + 1000);
}

function fatal(reason: unknown) {
  const message = reason instanceof Error ? reason.message : String(reason);
  app.innerHTML = `<div class="page"><div class="empty">${CLOCK_ICON}<span>${esc(
    t(`没能打开：${message}`, `Couldn't open: ${message}`),
  )}</span><button class="btn primary save" id="reload">${esc(t("重新加载", "Reload"))}</button></div></div>`;
  app.querySelector("#reload")?.addEventListener("click", () => location.reload());
}

window.addEventListener("error", (event) => {
  if (!document.querySelector(".page")) fatal(event.error ?? event.message);
});
window.addEventListener("unhandledrejection", (event) => {
  if (!document.querySelector(".page")) fatal(event.reason);
});

start().catch(fatal);
