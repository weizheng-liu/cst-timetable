// 空き教室の検索用に、全学科＋共通・教養の時間割から「教室ごとの使用コマ」だけを抜き出す。
// 入力：public/data/<年度>/dept-*.json（シラバスのデータ）。出力：public/data/<年度>/rooms.json（生成物、git には入れない）。
// 教室の一覧は「時間割に一度でも出てきた教室」。実験・実習と卒業研究にしか使われない部屋（実験室など）は、
// 自習に使える場所ではないので一覧から外す。
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const ROOM_RE = /^(\d{4}|S\d{3})$/; // 船橋 1021 / 駿河台 0144・S505。0000・9999 は未定などの仮の値
const PLACEHOLDER = new Set(["0000", "9999"]);
const LAB_ONLY = new Set(["実験・実習", "卒業研究"]);

const termCode = (t) => (t === "前期" ? "前" : t === "後期" ? "後" : "年");
const unscheduled = (c) => c.slots.length > 0 && c.slots.every((s) => s.day === 6 && s.period === 6);

/** 学期の授業期間：開始は授業日の 5 パーセンタイル、終わりは各科目の最終回の 90 パーセンタイル */
function termWindow(courses, term) {
  const dates = [];
  const lasts = [];
  for (const c of courses) {
    if (c.term !== term) continue;
    const ds = c.sessions.map((s) => s.date).filter((d) => /^20\d\d-\d\d-\d\d$/.test(d ?? ""));
    if (!ds.length) continue;
    dates.push(...ds);
    lasts.push(ds.reduce((a, b) => (a > b ? a : b)));
  }
  if (!dates.length) return null;
  dates.sort();
  lasts.sort();
  return { start: dates[Math.floor(dates.length * 0.05)], end: lasts[Math.floor(lasts.length * 0.9)] };
}

export function buildRooms(courses) {
  const uses = new Map(); // campus -> room -> Map(key -> use)
  const teaching = new Map(); // campus -> Set(room) 講義・演習に使われる部屋
  let maxPeriod = 6;
  for (const c of courses) {
    const room = (c.room ?? "").normalize("NFKC").trim().toUpperCase();
    if (!c.campus || !ROOM_RE.test(room) || PLACEHOLDER.has(room) || unscheduled(c)) continue;
    const byRoom = uses.get(c.campus) ?? new Map();
    uses.set(c.campus, byRoom);
    const list = byRoom.get(room) ?? new Map();
    byRoom.set(room, list);
    if (!LAB_ONLY.has(c.lectureType ?? "")) {
      const set = teaching.get(c.campus) ?? new Set();
      set.add(room);
      teaching.set(c.campus, set);
    }
    for (const s of c.slots) {
      maxPeriod = Math.max(maxPeriod, s.period);
      const key = `${termCode(c.term)}${s.day}${s.period}${c.name}`;
      if (!list.has(key)) list.set(key, [termCode(c.term), s.day, s.period, c.name]);
    }
  }
  const campuses = {};
  for (const [campus, byRoom] of [...uses].sort()) {
    const rooms = {};
    for (const [room, list] of [...byRoom].sort()) {
      if (!teaching.get(campus)?.has(room)) continue;
      rooms[room] = [...list.values()].sort((a, b) => a[1] - b[1] || a[2] - b[2]);
    }
    campuses[campus] = rooms;
  }
  return { terms: { 前期: termWindow(courses, "前期"), 後期: termWindow(courses, "後期") }, maxPeriod, campuses };
}

export function writeRooms(publicData = "public/data") {
  if (!existsSync(join(publicData, "years.json"))) return null;
  const { latest } = JSON.parse(readFileSync(join(publicData, "years.json"), "utf8"));
  const dir = join(publicData, String(latest));
  if (!existsSync(dir)) return null;
  const courses = readdirSync(dir)
    .filter((f) => /^dept-\d+\.json$/.test(f))
    .flatMap((f) => JSON.parse(readFileSync(join(dir, f), "utf8")).courses);
  // 同じ科目が学科と共通の両方に入っていることがあるので id で重複を除く
  const unique = [...new Map(courses.map((c) => [c.id, c])).values()];
  const out = { year: latest, ...buildRooms(unique) };
  writeFileSync(join(dir, "rooms.json"), JSON.stringify(out));
  return out;
}
