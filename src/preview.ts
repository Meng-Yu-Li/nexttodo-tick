// 只在预览页里用：假装有 NextTodo 的 nt 和几条记录，看界面长什么样。不进插件包。
export {};

const store = new Map<string, unknown>([
  ["t:1", { id: "1", title: "电动车充电", note: "楼下充电桩", tag: "生活", dates: ["2026-12-13", "2026-12-12", "2026-12-09", "2026-11-28", "2026-09-28"], created: 1 }],
  ["t:2", { id: "2", title: "洗头", tag: "生活", dates: ["2026-11-26", "2026-11-20", "2026-11-13"], created: 2 }],
  ["t:3", { id: "3", title: "打印机加墨", note: "换鼓", tag: "工作", dates: ["2026-12-09", "2026-06-21"], created: 3 }],
  ["t:4", { id: "4", title: "浇花", dates: [], created: 4 }],
]);

Object.assign(globalThis, {
  nt: {
    context: {
      place: "page",
      user: "preview",
      language: "zh",
      theme: { base: "default", dark: false },
      layout: "narrow",
      can: { notify: true },
    },
    on: () => () => {},
    data: async () => ({ tasks: [], folders: [], dependencies: [], completions: [], shares: [], people: [] }),
    apply: async () => {},
    id: () => crypto.randomUUID(),
    storage: {
      get: async (key: string) => store.get(key),
      set: async (key: string, value: unknown) => void store.set(key, value),
      remove: async (key: string) => void store.delete(key),
      keys: async () => [...store.keys()],
    },
    badges: { set: async () => {}, list: async () => [] },
    notify: { schedule: async () => {}, cancel: async () => {} },
    ui: {
      open: async () => {},
      toast: async (text: string) => console.log("toast", text),
      confirm: async () => true,
      pickTask: async () => null,
      pickFolder: async () => null,
      pickDate: async () => "2026-12-20",
      pickDate2: async () => null,
      choose: async () => null,
      openUrl: async () => {},
      close: async () => {},
    },
  },
});

await import("./main");
