import type { Course } from "./types";
import { EXAM_REMINDER_DAYS, HOMEWORK_REMINDER_DAYS, type Alert } from "./alerts";
import { normName } from "./credits";

/**
 * 「任務」：試験・重要なお知らせ・オンライン授業・課題を、期限の近い順に 1 つの一覧にする。
 * 出どころは 2 つ：シラバス／自分の目印（alerts.ts）と、Canvas（中継サーバー経由で取得、canvas.ts）。
 * 種類の色は原神の任務に合わせる：試験 = 魔神任務（金）、重要 = 伝説任務（紫）、オンライン = 世界任務（青）、課題 = 依頼（白）。
 */
export type QuestKind = "exam" | "legend" | "world" | "commission";
export const QUEST_ORDER: QuestKind[] = ["exam", "legend", "world", "commission"];

export interface Quest {
  key: string;
  kind: QuestKind;
  title: string;
  date: string; // YYYY-MM-DD（日本時間）
  time?: string | null; // HH:MM（締切の時刻。終日なら null）
  course?: Course | null; // 時間割の科目と照合できたとき
  courseLabel?: string | null; // Canvas のコース名（照合できなくても出す）
  url?: string | null;
  done?: boolean;
  source: "canvas" | "syllabus" | "me";
  alertKind?: Alert["kind"]; // シラバス・目印由来のとき、その種類（試験・休講…）
  canvasId?: string; // Canvas 由来なら CanvasItem.id（中身を開くとき）
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d: string, n: number) => {
  const x = new Date(d + "T00:00:00");
  x.setDate(x.getDate() + n);
  return iso(x);
};
/** その日を含む週の日曜日（月曜始まり）。weeks=1 で来週の日曜 */
export function weekEnd(today: string, weeks = 0): string {
  const wd = (new Date(today + "T00:00:00").getDay() + 6) % 7; // 月=0
  return addDays(today, 6 - wd + 7 * weeks);
}

/** 試験・課題は今日からの日数で数える。授業やお知らせは週でまとめる。 */
export function inWindow(q: Pick<Quest, "kind" | "date" | "alertKind">, today: string): boolean {
  if (q.date < today) return false;
  if (q.kind === "exam") return q.date <= addDays(today, EXAM_REMINDER_DAYS);
  if (q.kind === "commission" && q.alertKind !== "note") return q.date <= addDays(today, HOMEWORK_REMINDER_DAYS);
  return q.date <= weekEnd(today, 1);
}

/** 今週・来週・再来週 */
export function weekOf(date: string, today: string): 0 | 1 | 2 {
  if (date <= weekEnd(today, 0)) return 0;
  if (date <= weekEnd(today, 1)) return 1;
  return 2;
}

const EXAM_RE = /試験|テスト|考査|考试|测验|(?:^|[^a-z])(?:exams?|examinations?|quiz|quizzes|tests?)(?![a-z])/i;
const WORLD_RE = /オンライン|オンデマンド|遠隔|配信|zoom|teams|webex|google ?meet|online|on-demand|ondemand|動画/i;
const LEGEND_RE = /休講|補講|変更|重要|注意|延期|中止|教室|お知らせ|連絡|締切|〆切|期限/;

/** Canvas の項目の種類から任務の種類を決める */
export function classifyCanvas(type: string, title: string): QuestKind {
  if (type === "announcement") return WORLD_RE.test(title) ? "world" : "legend";
  if (type === "quiz" || EXAM_RE.test(title)) return "exam";
  if (type === "assignment" || type === "discussion_topic") return "commission";
  if (WORLD_RE.test(title)) return "world";
  if (LEGEND_RE.test(title)) return "legend";
  return "commission";
}

/** シラバス・自分の目印（Alert）を任務にする */
export function questFromAlert(a: Alert): Quest {
  const kind: QuestKind = a.kind === "exam" || a.kind === "quiz" ? "exam" : a.kind === "cancel" ? "legend" : a.kind === "online" ? "world" : "commission";
  return {
    key: `al:${a.course.id}:${a.kind}:${a.date}`,
    kind,
    title: a.text ?? "",
    date: a.date,
    course: a.course,
    source: a.byUser ? "me" : "syllabus",
    alertKind: a.kind,
  };
}

/** Canvas のコース名（例：「2026後期 電気回路Ⅱ（月1）」）を時間割の科目に当てる。いちばん長く一致した名前を採る */
export function matchCourse(label: string, courses: Course[]): Course | null {
  const l = normName(label);
  if (!l) return null;
  let best: Course | null = null;
  for (const c of courses) {
    const n = normName(c.name);
    if (n.length >= 2 && l.includes(n) && (!best || n.length > normName(best.name).length)) best = c;
  }
  return best;
}

/** 並べ替え：日付 → 種類（試験が先）→ 時刻 */
export function sortQuests(qs: Quest[]): Quest[] {
  return [...qs].sort((a, b) => a.date.localeCompare(b.date) || QUEST_ORDER.indexOf(a.kind) - QUEST_ORDER.indexOf(b.kind) || (a.time ?? "99").localeCompare(b.time ?? "99"));
}

/** 科目ごとにいちばん大事な任務（マスの菱形に使う）。終わったものは除く */
export function questByCourse(qs: Quest[]): Map<string, Quest> {
  const m = new Map<string, Quest>();
  for (const q of qs) {
    if (!q.course || q.done) continue;
    const cur = m.get(q.course.id);
    if (!cur || QUEST_ORDER.indexOf(q.kind) < QUEST_ORDER.indexOf(cur.kind) || (q.kind === cur.kind && q.date < cur.date)) m.set(q.course.id, q);
  }
  return m;
}

/** 日数の差（今日 = 0） */
export function daysUntil(date: string, today: string): number {
  return Math.round((new Date(date + "T00:00:00").getTime() - new Date(today + "T00:00:00").getTime()) / 864e5);
}
