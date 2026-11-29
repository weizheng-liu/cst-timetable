import { addDays, classifyCanvas, weekEnd, type QuestKind } from "./quests";

/**
 * Canvas（nu.instructure.com）の課題・小テスト・お知らせを取ってくる。
 * 学校の Canvas はほかのサイトからの読み取り（CORS）を許していないので、利用者が自分で置いた
 * 中継サーバー（Cloudflare Worker、/canvas-proxy/worker.js）を通す。
 * アクセストークンはこの端末の localStorage にだけ置き、JSON 保存にも含めない。
 */
export const DEFAULT_PROXY = "https://cst-canvas.liuweizheng666.workers.dev";
const KEY = "cst-timetable:canvas";
const CACHE_VERSION = 2;

export interface CanvasItem {
  id: string;
  kind: QuestKind;
  type: string; // assignment / quiz / announcement / discussion_topic / calendar_event …
  title: string;
  course: string; // コース名（context_name）
  date: string; // YYYY-MM-DD（日本時間）
  time: string | null; // HH:MM（日本時間。終日なら null）
  url: string | null;
  done: boolean;
  cid?: string | null; // Canvas のコース id（内容を取りに行くとき）
  pid?: string | null; // 課題・小テスト・お知らせの id
  points?: number | null; // 配点
}

export interface CanvasConfig {
  proxy: string;
  token: string;
  syncedAt: string | null; // ISO
  items: CanvasItem[];
  error: string | null;
}

export const emptyCanvas = (): CanvasConfig => ({ proxy: DEFAULT_PROXY, token: "", syncedAt: null, items: [], error: null });

export function loadCanvas(): CanvasConfig {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyCanvas();
    const x = JSON.parse(raw);
    const base = emptyCanvas();
    const currentCache = x.cacheVersion === CACHE_VERSION;
    const items: CanvasItem[] = Array.isArray(x.items) ? x.items.filter(okItem) : [];
    return {
      proxy: typeof x.proxy === "string" && /^https:\/\//.test(x.proxy) ? x.proxy : base.proxy,
      token: typeof x.token === "string" ? x.token.slice(0, 200) : "",
      // 旧キャッシュの日付だけでは、締切か公開日かを判別できない。お知らせを残し、予定は再同期する。
      items: (currentCache ? items : items.filter((item) => item.type === "announcement").map((item) => ({ ...item, kind: classifyCanvas(item.type, item.title) }))).slice(0, 300),
      syncedAt: currentCache && typeof x.syncedAt === "string" ? x.syncedAt : null,
      error: typeof x.error === "string" ? x.error : null,
    };
  } catch {
    return emptyCanvas();
  }
}

export function saveCanvas(c: CanvasConfig) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...c, cacheVersion: CACHE_VERSION }));
  } catch {
    /* 容量オーバー：この表示中だけ有効 */
  }
}

const okItem = (i: any): i is CanvasItem =>
  i && typeof i.id === "string" && typeof i.title === "string" && typeof i.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(i.date) && ["exam", "legend", "world", "commission"].includes(i.kind);

const tokyo = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** ISO の日時 → 日本時間の日付と時刻 */
export function tokyoParts(isoTime: string): { date: string; time: string } | null {
  const d = new Date(isoTime);
  if (isNaN(d.getTime())) return null;
  const p = Object.fromEntries(tokyo.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

const AVAILABILITY_EVENT = /公開\s*(?:日時?|時刻|開始)|(?:閲覧|解答|提出)(?:の)?開始|解錠|解放|解锁|\bunlock(?:ed|s)?\b|available from/i;

/** planner/items の 1 件を CanvasItem にする（使えないものは null） */
export function fromPlanner(x: any, origin = "https://nu.instructure.com"): CanvasItem | null {
  if (!x || typeof x !== "object") return null;
  const type = String(x.plannable_type ?? "");
  if (type === "planner_note" || type === "wiki_page") return null;
  const p = x.plannable ?? {};
  const title = String(p.title ?? p.name ?? "").trim();
  const allDay = typeof p.all_day_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.all_day_date);
  // 課題・小テストの公開日や planner 上の日付を提出期限として流用しない。
  let when: unknown = p.due_at;
  if (type === "announcement") when = p.posted_at ?? x.plannable_date;
  if (type === "calendar_event") {
    if (AVAILABILITY_EVENT.test(title) || (p.unlock_at && p.unlock_at === p.start_at)) return null;
    when = p.start_at ?? (allDay ? p.all_day_date : null);
  }
  if (!title || typeof when !== "string" || !when) return null;
  const tp = tokyoParts(when);
  if (!tp) return null;
  const sub = x.submissions;
  const done = !!(x.planner_override?.marked_complete || (sub && typeof sub === "object" && (sub.submitted || sub.excused || sub.graded)));
  const url = typeof x.html_url === "string" ? (x.html_url.startsWith("http") ? x.html_url : origin + x.html_url) : null;
  return {
    id: `${type}:${x.plannable_id ?? p.id ?? title}`,
    kind: classifyCanvas(type, title),
    type,
    title: title.slice(0, 160),
    course: String(x.context_name ?? "").slice(0, 120),
    date: type === "calendar_event" && allDay ? p.all_day_date : tp.date,
    time: type === "calendar_event" && allDay ? null : tp.time,
    url,
    done,
    cid: x.course_id != null ? String(x.course_id) : null,
    pid: x.plannable_id != null ? String(x.plannable_id) : p.id != null ? String(p.id) : null,
    points: typeof p.points_possible === "number" ? p.points_possible : null,
  };
}

/** 任務の中身（課題の説明・お知らせの本文）を取る API のパス。取れない種類は null */
export function detailPath(it: Pick<CanvasItem, "type" | "cid" | "pid">): string | null {
  const id = it.pid && /^\d+$/.test(it.pid) ? it.pid : null;
  const c = it.cid && /^\d+$/.test(it.cid) ? it.cid : null;
  if (!id) return null;
  if (it.type === "calendar_event") return `/api/v1/calendar_events/${id}`;
  if (!c) return null;
  if (it.type === "assignment") return `/api/v1/courses/${c}/assignments/${id}`;
  if (it.type === "quiz") return `/api/v1/courses/${c}/quizzes/${id}`;
  if (it.type === "discussion_topic" || it.type === "announcement") return `/api/v1/courses/${c}/discussion_topics/${id}`;
  return null;
}

export interface CanvasDetail {
  html: string; // Canvas の本文（未加工の HTML。表示前に sanitize する）
  points: number | null;
  submit: string[]; // 提出方法（online_upload など）
  author: string | null; // お知らせの投稿者
}

const detailCache = new Map<string, CanvasDetail>();
/** 同期・連携の変更のたびに中身の控えを捨てる（先生が説明を直したら取り直す） */
export const clearDetailCache = () => detailCache.clear();

/** 任務 1 件の中身。取れた分は表示中だけ覚えておく */
export async function fetchDetail(cfg: Pick<CanvasConfig, "proxy" | "token">, it: CanvasItem, f: typeof fetch = fetch): Promise<CanvasDetail> {
  const path = detailPath(it);
  if (!path) throw new CanvasError("other", "no detail");
  const hit = detailCache.get(it.id);
  if (hit) return hit;
  let res: Response;
  try {
    res = await f(cfg.proxy.replace(/\/+$/, "") + path, { headers: { Authorization: `Bearer ${cfg.token.trim()}` } });
  } catch {
    throw new CanvasError("network", "network");
  }
  if (res.status === 401) throw new CanvasError("token", "401");
  // 中継サーバー自身の拒否（古い worker.js は新しいパスを 404 で断る）には X-Upstream-Status が付かない
  if ((res.status === 403 || res.status === 404) && res.headers.get("X-Upstream-Status") == null) throw new CanvasError("proxy", String(res.status));
  if (!res.ok) throw new CanvasError("other", String(res.status));
  const x: any = await res.json().catch(() => null);
  if (!x || typeof x !== "object") throw new CanvasError("other", "unexpected");
  const d: CanvasDetail = {
    html: String(x.description ?? x.message ?? ""),
    points: typeof x.points_possible === "number" ? x.points_possible : null,
    submit: Array.isArray(x.submission_types) ? x.submission_types.filter((s: unknown) => typeof s === "string" && s !== "none" && s !== "not_graded") : [],
    author: typeof x.user_name === "string" ? x.user_name : typeof x.author?.display_name === "string" ? x.author.display_name : null,
  };
  detailCache.set(it.id, d);
  return d;
}

export class CanvasError extends Error {
  constructor(public code: "token" | "proxy" | "network" | "other", msg: string) {
    super(msg);
  }
}

/** 中継サーバーから、今日から再来週の終わりまでの予定を取る（最大 3 ページ） */
export async function fetchCanvas(cfg: Pick<CanvasConfig, "proxy" | "token">, today: string, f: typeof fetch = fetch): Promise<CanvasItem[]> {
  if (!cfg.token.trim()) throw new CanvasError("token", "no token");
  const base = cfg.proxy.replace(/\/+$/, "");
  const start = addDays(today, -1);
  const end = addDays(weekEnd(today, 2), 1);
  let url: string | null = `${base}/api/v1/planner/items?start_date=${start}&end_date=${end}&per_page=100`;
  const out: CanvasItem[] = [];
  for (let page = 0; url && page < 3; page++) {
    let res: Response;
    try {
      res = await f(url, { headers: { Authorization: `Bearer ${cfg.token.trim()}` } });
    } catch {
      throw new CanvasError("network", "network");
    }
    if (res.status === 401) throw new CanvasError("token", "401");
    if (res.status === 403 || res.status === 404) throw new CanvasError("proxy", String(res.status));
    if (!res.ok) throw new CanvasError("other", String(res.status));
    let data: any;
    try {
      data = await res.json();
    } catch {
      throw new CanvasError("proxy", "not json");
    }
    if (!Array.isArray(data)) throw new CanvasError("other", "unexpected");
    for (const x of data) {
      const it = fromPlanner(x);
      if (it && !out.some((o) => o.id === it.id)) out.push(it);
    }
    url = nextLink(res.headers.get("Link"));
  }
  return out;
}

/** Link ヘッダーの rel="next" */
export function nextLink(link: string | null): string | null {
  if (!link) return null;
  for (const part of link.split(",")) {
    const m = part.match(/<([^>]+)>\s*;\s*rel="next"/);
    if (m) return m[1];
  }
  return null;
}

/** 前回の同期から 30 分以上たっていれば取り直す */
export const isStale = (c: CanvasConfig, now = Date.now()) => !c.syncedAt || now - new Date(c.syncedAt).getTime() > 30 * 60 * 1000;
