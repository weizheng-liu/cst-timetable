// 空き教室：全学科の時間割に出てくる教室のうち、そのコマに授業が入っていない部屋。
// データは scripts/build_rooms.mjs が作る public/data/<年度>/rooms.json。
// 「時間割に授業がない」だけで、サークルの利用・補講・試験・予約は分からない（画面に必ず書く）。
import { k } from "./i18n";
import type { PeriodTimes } from "./periods";

/** [学期 前/後/年, 曜日 1=月, 時限, 科目名] */
export type RoomUse = [string, number, number, string];

export interface RoomsData {
  year: number;
  terms: Record<"前期" | "後期", { start: string; end: string } | null>;
  maxPeriod: number;
  campuses: Record<string, Record<string, RoomUse[]>>;
}

export interface Building {
  key: string; // 並べ替え用
  label: string; // 「10号館」「タワー・スコラ」
  n?: number; // 号館の番号（i18n の差し込み用）
  other?: boolean; // 番号から建物が分からない部屋
}

export interface RoomStatus {
  room: string;
  building: Building;
  floor: number | null;
  /** その日の各時限の授業（なければ null）。添字 0 = 1限 */
  day: (string | null)[];
  /** 選んだ時限がすべて空いているか */
  free: boolean;
  /** 選んだ時限を含む、続けて空いている時限の範囲（選んだ時限が飛び飛び・空いていなければ null） */
  run: { from: number; to: number } | null;
  /** 空きが終わったあとの授業（その日の最後まで空いていれば null） */
  next: { period: number; name: string } | null;
}

/** 「続けて空き」の段階。2コマ以上から最後の時限まで */
export const runSteps = (maxPeriod: number) => Array.from({ length: maxPeriod - 1 }, (_, i) => i + 2);

/** 選んだ時限が 1 つながり（3・4 限など）か。飛び飛び（2・5 限）だと「続けて空き」は決められない */
export const contiguous = (periods: number[]) => {
  const ps = [...periods].sort((a, b) => a - b);
  return ps.every((p, i) => i === 0 || p === ps[i - 1] + 1);
};

/**
 * 「続けて空き」のボタンを押したときの次の段階。選んだ時限の数より小さい段階は意味がない（必ず満たす）ので飛ばす。
 * 最後の段階の次は null（絞り込みなし）。
 */
export function nextRunStep(cur: number | null, selected: number, maxPeriod: number): number | null {
  const steps = runSteps(maxPeriod).filter((n) => n > selected);
  if (cur == null) return steps[0] ?? null;
  return steps.find((n) => n > cur) ?? null;
}

const OTHER: Building = { key: "z", label: k("学科の部屋など"), other: true };

/**
 * 教室番号から建物と階を読む。
 * 船橋 1021 = 10号館 2階、0633 = 6号館 3階。駿河台 0144 = 1号館 4階、S505 = タワー・スコラ 5階。
 * 9xxx（船橋）・8xxx（駿河台）は学科の部屋などで、番号から建物が分からない。
 */
export function placeOf(campus: string, room: string): { building: Building; floor: number | null } {
  const funa = campus === "船橋" ? /^(1[0-4]|0[1-9])(\d)\d$/.exec(room) : null;
  const num = campus === "駿河台" ? /^0([1-9])(\d)\d$/.exec(room) : null;
  const m = funa ?? num;
  if (m) {
    const n = Number(m[1]);
    return { building: { key: String(n).padStart(2, "0"), label: k("{n}号館"), n }, floor: Number(m[2]) || null };
  }
  const s = campus === "駿河台" ? /^S(\d)\d\d$/.exec(room) : null;
  if (s) return { building: { key: "S", label: k("タワー・スコラ") }, floor: Number(s[1]) || null };
  return { building: OTHER, floor: null };
}

const inTermCode = (code: string, term: "前期" | "後期") => code === "年" || code === (term === "前期" ? "前" : "後");

/** 選んだキャンパス・学期・曜日・時限（複数可）での、全教室の空き状況。空きは「選んだ時限がすべて空いている」 */
export function roomStatus(data: RoomsData, campus: string, term: "前期" | "後期", day: number, periods: number[], maxPeriod = data.maxPeriod): RoomStatus[] {
  const rooms = data.campuses[campus] ?? {};
  const ps = [...periods].sort((a, b) => a - b);
  const together = ps.length > 0 && contiguous(ps);
  return Object.entries(rooms).map(([room, uses]) => {
    const row: (string | null)[] = Array.from({ length: maxPeriod }, () => null);
    for (const [code, d, p, name] of uses) {
      if (d !== day || p < 1 || p > maxPeriod || !inTermCode(code, term)) continue;
      row[p - 1] = row[p - 1] ? `${row[p - 1]} / ${name}` : name;
    }
    const free = ps.length > 0 && ps.every((p) => !row[p - 1]);
    let run: RoomStatus["run"] = null;
    let next: RoomStatus["next"] = null;
    if (free && together) {
      let from = ps[0];
      let to = ps[ps.length - 1];
      while (from > 1 && !row[from - 2]) from--;
      while (to < maxPeriod && !row[to]) to++;
      run = { from, to };
      if (to < maxPeriod) next = { period: to + 1, name: row[to]! };
    } else if (free) {
      const last = ps[ps.length - 1];
      let to = last;
      while (to < maxPeriod && !row[to]) to++;
      if (to < maxPeriod) next = { period: to + 1, name: row[to]! };
    }
    return { room, ...placeOf(campus, room), day: row, free, run, next };
  });
}

/** 続けて空いているコマ数（選んだ時限を含む範囲） */
export const runLength = (r: RoomStatus) => (r.run ? r.run.to - r.run.from + 1 : 0);

/** 建物ごとにまとめる（号館の番号順、タワー・スコラ、最後に番号から分からない部屋） */
export function groupByBuilding(list: RoomStatus[]): { building: Building; rooms: RoomStatus[] }[] {
  const by = new Map<string, { building: Building; rooms: RoomStatus[] }>();
  for (const r of list) {
    const g = by.get(r.building.key) ?? { building: r.building, rooms: [] };
    g.rooms.push(r);
    by.set(r.building.key, g);
  }
  return [...by.values()]
    .sort((a, b) => a.building.key.localeCompare(b.building.key))
    .map((g) => ({ ...g, rooms: g.rooms.sort((a, b) => a.room.localeCompare(b.room)) }));
}

const hm = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const tokyoParts = (now: Date) => {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tokyo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => f.find((x) => x.type === t)?.value ?? "";
  return { wd: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday")) + 1, min: Number(get("hour")) * 60 + Number(get("minute")) };
}

/**
 * 開いたときの曜日・時限（日本時間）。授業中ならその時限、休み時間なら次の時限。
 * その日の授業が終わっていれば次の日の 1 限、日曜は月曜。now=true は「いま授業中の時限」。
 */
export function defaultSlot(times: PeriodTimes, maxPeriod: number, date = new Date(), showSat = true): { day: number; period: number; now: boolean } {
  const { wd, min } = tokyoParts(date);
  const lastDay = showSat ? 6 : 5;
  if (wd >= 1 && wd <= lastDay) {
    for (let p = 1; p <= maxPeriod; p++) {
      const t = times[p];
      if (!t) continue;
      if (min < hm(t[1])) return { day: wd, period: p, now: min >= hm(t[0]) };
    }
  }
  return { day: wd >= lastDay ? 1 : wd + 1, period: 1, now: false };
}

/**
 * 今日が授業期間かどうか（シラバスの授業日から推定）。
 * 期間外（試験期間・休み）なら教室の使い方が時間割と違うので強く注意する。
 */
export function termNotice(data: RoomsData, term: "前期" | "後期", today: string): "before" | "after" | null {
  const w = data.terms[term];
  if (!w) return null;
  if (today < w.start) return "before";
  if (today > w.end) return "after";
  return null;
}

let request: Promise<RoomsData> | null = null;

export function loadRooms(year: number): Promise<RoomsData> {
  return (request ??= fetch(`${import.meta.env.BASE_URL}data/${year}/rooms.json`, { cache: "no-cache" })
    .then((r) => {
      if (!r.ok) throw new Error(`rooms: HTTP ${r.status}`);
      return r.json() as Promise<RoomsData>;
    })
    .catch((e) => {
      request = null;
      throw e;
    }));
}
