// 一条“做过什么”的记录：名字、备注、分类，加上做过的那几天。
export interface Tracked {
  id: string;
  title: string;
  note?: string;
  tag?: string;
  /** "2026-12-13"，最近做的在前。 */
  dates: string[];
  created: number;
}

const KEY = "t:";

const pad = (n: number) => String(n).padStart(2, "0");

/** 本地时区的 "2026-12-13"。 */
export function dayKey(date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayKey(): string {
  return dayKey();
}

export function parseKey(key: string): { y: number; m: number; d: number } {
  const [y, m, d] = key.split("-").map(Number);
  return { y, m, d };
}

/** 到今天差了多少天：今天 0，昨天 1。 */
export function daysAgo(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  const then = Date.UTC(y, m - 1, d);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today - then) / 86400000);
}

/** 两个日期键之间隔了几天。 */
export function gapBetween(later: string, earlier: string): number {
  const [y1, m1, d1] = later.split("-").map(Number);
  const [y2, m2, d2] = earlier.split("-").map(Number);
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / 86400000);
}

/** 星期几，0 是周日。 */
export function weekdayOf(key: string): number {
  const { y, m, d } = parseKey(key);
  return new Date(y, m - 1, d).getDay();
}

export async function loadTracked(): Promise<Tracked[]> {
  const keys = (await nt.storage.keys()).filter((key) => key.startsWith(KEY));
  const list: Tracked[] = [];
  for (const key of keys) {
    const value = await nt.storage.get(key);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const item = value as unknown as Tracked;
      item.dates = Array.isArray(item.dates) ? item.dates.filter((d) => typeof d === "string").sort().reverse() : [];
      list.push(item);
    }
  }
  return list;
}

/** 交给 nt.storage 的只能是 JSON，undefined 的字段要去掉。 */
function toJson(item: Tracked): Record<string, string | number | string[]> {
  const out: Record<string, string | number | string[]> = {};
  for (const [key, value] of Object.entries(item)) {
    if (value !== undefined) out[key] = value as string | number | string[];
  }
  return out;
}

export async function saveTracked(item: Tracked): Promise<void> {
  await nt.storage.set(KEY + item.id, toJson(item) as unknown as Parameters<typeof nt.storage.set>[1]);
}

export async function removeTracked(id: string): Promise<void> {
  await nt.storage.remove(KEY + id);
}

export function newTracked(): Tracked {
  return { id: nt.id(), title: "", dates: [], created: Date.now() };
}

/** 最近做的排前面；一次没做过的按创建时间。 */
export function sortTracked(list: Tracked[]): Tracked[] {
  return [...list].sort((a, b) => {
    const lastA = a.dates[0];
    const lastB = b.dates[0];
    if (lastA && lastB) return lastA === lastB ? a.title.localeCompare(b.title) : lastA < lastB ? 1 : -1;
    if (lastA) return -1;
    if (lastB) return 1;
    return a.created - b.created;
  });
}

/** 一共做过几次，平均隔几天。 */
export function statsOf(item: Tracked): { count: number; average: number | null } {
  const count = item.dates.length;
  if (count < 2) return { count, average: null };
  const span = gapBetween(item.dates[0], item.dates[count - 1]);
  return { count, average: Math.round((span / (count - 1)) * 10) / 10 };
}

/** 某个月里做过的那几天，返回日号。 */
export function daysInMonth(item: Tracked, year: number, month: number): Set<number> {
  const prefix = `${year}-${pad(month)}-`;
  const days = new Set<number>();
  for (const key of item.dates) if (key.startsWith(prefix)) days.add(Number(key.slice(8)));
  return days;
}
