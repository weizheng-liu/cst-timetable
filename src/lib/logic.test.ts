import precisionReq from "../../data/requirements/2025_precision.json";
import { describe, expect, it } from "vitest";
import { buildCells, clashesWith, findConflicts, isUnscheduled } from "./schedule";
import { inputGroups, progress } from "./credits";
import { buildIcs } from "./ics";
import { allPlans, sanitize, switchPlan, viewGradeOf } from "./store";
import { currentSession, examOf, isRotation, setNote, toggleMark, upcoming } from "./alerts";
import { buildCatalog } from "./catalog";
import { resolveTimes } from "./periods";
import { eligibleFor } from "./eligibility";
import { tracePath } from "../components/Grid";
import { normalizeTime } from "../components/Settings";
import type { Course, Requirements } from "./types";
import { resolveOptions, slotText } from "./resolve";
import { bookmarklet, codesFromHash, entriesFromHash, parseCodes, parseEntries, resolveEntries } from "./importer";
import { gradeKey, groupTag, summarize, type Grades } from "./grades";
import { planRequired } from "./autoplan";
import { categoryOf, evalParts } from "./data";
import { customToCourse, sanitizeCustom } from "./custom";
import { hashText, isEnglishCourse, translator } from "./syllabus-tr";
import { SYLLABUS_ZH } from "./syllabus-zh";
import { conditionsOf, cumulativeGpa, focusOf, mentionsOf, predictGpa, strategyOf } from "./strategy";
import { chosenIds, dayOf, detectGrid, gradeForYear, headerInfo, inkRatio, matchCells, parseCell, periodOf, sequence, similarity } from "./screenshot";
import { campusTravel, funabashiPlace } from "./campus";
import { arrivalTiming, classTime, currentAndNext, lessonsOn } from "./dusk";
import { PERIOD_TIMES } from "./periods";

const mk = (id: string, name: string, term: Course["term"], slots: [number, number][], extra: Partial<Course> = {}): Course => ({
  id, pageId: 1, code: id, name, subtitle: "", teachers: ["教員 太郎"], department: "09", syllabusDepartment: "09", grade: 2,
  term, slots: slots.map(([day, period]) => ({ day, period })), credits: 2, lectureType: "講義", classGroup: null, notes: [],
  campus: "船橋", room: "1431", classFormat: "対面", onlineMethod: null, objectives: "", lectureForm: "",
  evaluation: { text: "", parts: [], tags: [] }, textbooks: [], sessions: [], hasDetail: true, url: "https://example.invalid", ...extra,
});

describe("dusk campus trips", () => {
  it("uses the published floor code without guessing unlisted halls or floor zero", () => {
    expect(funabashiPlace("船橋", "７２１")).toMatchObject({ building: 7, floor: 2 });
    expect(funabashiPlace("船橋", "1013")).toMatchObject({ building: 10, floor: 1 });
    expect(funabashiPlace("船橋", "1204")).toMatchObject({ building: 12, floor: null });
    expect(funabashiPlace("船橋", "521")).toMatchObject({ building: 5, floor: null });
    expect(funabashiPlace("船橋", "5号館 2階 521教室")).toMatchObject({ building: 5, floor: 2 });
    expect(funabashiPlace("駿河台", "721")).toBeNull();
  });

  it("adds both buildings' indoor travel and uses direct stairs within one hall", () => {
    const route = { meters: 208, points: [] };
    const from = { building: 5, floor: 2 };
    const to = { building: 7, floor: 2 };
    expect(campusTravel({ from, to }, route)).toEqual({ outdoors: 156, stairs: 70, indoors: 120, total: 276, minutes: 5 });
    expect(campusTravel({ from: to, to: { building: 7, floor: 4 } }, null)).toMatchObject({ outdoors: 0, stairs: 80, minutes: 2 });
    expect(campusTravel({ from: { building: 7, floor: 4 }, to }, null)).toMatchObject({ stairs: 60 });
    expect(campusTravel({ from: { ...from, floor: null }, to }, route)).toBeNull();
  });

  it("keeps the grace cutoff separate from the two-minute buffer and waits for class to end", () => {
    const at = (time: string) => Date.parse(`2026-12-02T${time}+09:00`);
    const startsAt = at("13:20:00");
    const recommended = arrivalTiming(startsAt, 276, at("12:54:00"));
    expect(classTime(recommended.recommended)).toBe("13:13");
    expect(classTime(recommended.latest)).toBe("13:30");
    expect(recommended.status).toBe("buffered");
    expect(arrivalTiming(startsAt, 276, at("13:18:00")).status).toBe("grace");
    expect(arrivalTiming(startsAt, 276, at("13:25:24")).status).toBe("late");
    expect(arrivalTiming(startsAt, 276, at("13:00:00"), at("13:21:00"))).toMatchObject({ afterClass: true, status: "grace", arrival: at("13:25:36") });
  });

  it("merges linked periods, skips unavailable dates and honors online and cancelled overrides", () => {
    const date = "2026-12-02";
    const session = { date, kind: "regular" as const, mode: "face" as const, no: 1, content: "" };
    const earlier = mk("EARLY", "演習", "後期", [[3, 1], [3, 2]], { sessions: [session] });
    const next = mk("NEXT", "講義", "後期", [[3, 3]], { room: "721", sessions: [session] });
    const other = mk("OTHER", "休講", "後期", [[3, 4]], { sessions: [session] });
    const anotherDay = mk("LATER", "次週", "後期", [[3, 5]], { sessions: [{ ...session, date: "2026-12-09" }] });
    const lessons = lessonsOn([earlier, next, other, anotherDay], PERIOD_TIMES, { ["NEXT@" + date]: { online: true }, ["OTHER@" + date]: { cancel: true } }, date, 3);
    expect(lessons.map(({ course }) => course.id)).toEqual(["EARLY", "NEXT"]);
    expect(lessons[0]).toMatchObject({ firstPeriod: 1, lastPeriod: 2 });
    expect(classTime(lessons[0].endsAt)).toBe("12:30");
    expect(lessons[1]).toMatchObject({ online: true, place: null });
    expect(currentAndNext(lessons, Date.parse(`${date}T12:54:00+09:00`))).toMatchObject({ previous: lessons[0], next: lessons[1], activeCount: 0 });
  });
});

describe("conflicts", () => {
  const a = mk("A", "回路理論Ⅱ", "前期", [[3, 1], [3, 2]]);
  const b = mk("B", "電子回路Ⅰ", "前期", [[3, 2]]);
  const c = mk("C", "電子回路Ⅱ", "後期", [[3, 2]]);
  const y = mk("Y", "電子工学実験Ⅱ", "年間", [[3, 2]]);

  it("detects same term clash", () => {
    const cs = findConflicts([a, b]);
    expect(cs).toHaveLength(1);
    expect(cs[0]).toMatchObject({ day: 3, period: 2, term: "前期" });
  });
  it("ignores different terms", () => {
    expect(findConflicts([a, c])).toHaveLength(0);
    expect(clashesWith(c, [a])).toHaveLength(0);
  });
  it("year-long courses clash with both terms", () => {
    expect(clashesWith(y, [a, c]).map((x) => x.id).sort()).toEqual(["A", "C"]);
  });
  it("builds cells for a term view", () => {
    const cells = buildCells([a, c], "前期");
    expect(cells.get("3-1")?.map((x) => x.id)).toEqual(["A"]);
    expect(cells.get("3-2")?.map((x) => x.id)).toEqual(["A"]);
  });
});

describe("credits", () => {
  const req: Requirements = {
    entryYear: 2025, department: { code: "09", name: "電子工学科" }, verified: false,
    source: { url: "x", pages: [74, 75] }, totalCredits: 10,
    groups: [
      { id: "basic", label: "基礎", minCredits: 4, page: 74, parent: null },
      { id: "basic.math", label: "数学系", minCredits: 2, page: 74, parent: "basic" },
      { id: "major", label: "専門", minCredits: 6, requiredCredits: 2, page: 74, parent: null },
    ],
    courses: [
      { name: "微分積分学I", credits: 2, group: "basic.math", required: false, year: 1 },
      { name: "回路理論I", credits: 2, group: "major", required: true, year: 1 },
      { name: "回路理論II", credits: 2, group: "major", required: true, year: 1 },
    ],
  };
  it("matches by normalised name and rolls up into parents", () => {
    const sel = [mk("1", "微分積分学Ⅰ", "前期", [[1, 1]]), mk("2", "回路理論Ⅰ", "前期", [[1, 2]]), mk("3", "謎の科目", "前期", [[1, 3]])];
    const p = progress(req, sel);
    const g = Object.fromEntries(p.groups.map((x) => [x.group.id, x]));
    expect(g["basic.math"].total).toBe(2);
    expect(g["basic"].total).toBe(2);
    expect(g["basic"].missing).toBe(2);
    expect(g["major"].requiredLeft.map((r) => r.name)).toEqual(["回路理論II"]);
    expect(p.unmatched.map((c) => c.name)).toEqual(["謎の科目"]);
    expect(p.plannedTotal).toBe(6);
  });
  it("counts the same subject once when two sections are picked", () => {
    const p = progress(req, [mk("1", "回路理論Ⅰ", "前期", [[1, 1]]), mk("2", "回路理論Ⅰ", "後期", [[2, 2]])]);
    expect(p.groups.find((x) => x.group.id === "major")!.planned).toBe(2);
  });
  it("adds earned credits from leaf groups", () => {
    const p = progress(req, [], { "basic.math": 4, major: 6 });
    expect(p.earnedTotal).toBe(10);
    expect(p.missingTotal).toBe(0);
  });
});

describe("ics", () => {
  const c = mk("J51A", "回路理論Ⅰ", "前期", [[5, 1]], {
    sessions: [
      { no: 1, kind: "regular", date: "2026-04-17", mode: "face", content: "オームの法則" },
      { no: 2, kind: "regular", date: "2026-04-24", mode: "online", content: "電源" },
      { no: 3, kind: "regular", date: "2026-05-01", mode: "face", content: "休講", cancelled: true },
      { no: 1, kind: "ondemand", date: "2026-07-18", endDate: "2026-07-24", mode: "ondemand", content: "解説" },
    ],
  });
  const two = mk("J31C", "電磁気学Ⅰ及び演習", "前期", [[3, 1], [3, 2]], {
    sessions: [{ no: 1, kind: "regular", date: "2026-04-15", mode: "face", content: "静電界" }],
  });
  const r = buildIcs([c, two, mk("X", "日程なし", "前期", [[1, 1]])], new Date("2026-03-01T00:00:00Z"));

  it("creates one event per session and skips cancelled ones", () => {
    expect(r.events).toBe(4);
    expect(r.skippedCancelled).toBe(1);
    expect(r.coursesWithoutDates).toEqual(["日程なし"]);
    expect(r.text.match(/BEGIN:VEVENT/g)).toHaveLength(4);
  });
  it("uses period times in Asia/Tokyo", () => {
    expect(r.text).toContain("DTSTART;TZID=Asia/Tokyo:20260417T090000");
    expect(r.text).toContain("DTEND;TZID=Asia/Tokyo:20260417T104000");
    // 1-2限 spanning
    expect(r.text).toContain("DTSTART;TZID=Asia/Tokyo:20260415T090000");
    expect(r.text).toContain("DTEND;TZID=Asia/Tokyo:20260415T123000");
  });
  it("marks online sessions in the title", () => {
    expect(r.text).toContain("SUMMARY:【オンライン】回路理論Ⅰ");
    expect(r.text).toContain("DTSTART;VALUE=DATE:20260718");
    expect(r.text).toContain("DTEND;VALUE=DATE:20260725");
  });
  it("uses CRLF and folds long lines", () => {
    expect(r.text.includes("\r\n")).toBe(true);
    for (const line of r.text.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});

describe("custom period times", () => {
  it("are used for .ics and validated on import", () => {
    const c = mk("J1", "テスト", "前期", [[5, 1]], { sessions: [{ no: 1, kind: "regular", date: "2026-04-17", mode: "face", content: "x" }] });
    const r = buildIcs([c], new Date("2026-03-01T00:00:00Z"), resolveTimes({ "1": ["08:50", "10:30"], "2": ["11:00", "10:00"] }));
    expect(r.text).toContain("DTSTART;TZID=Asia/Tokyo:20260417T085000");
    expect(r.text).toContain("DTEND;TZID=Asia/Tokyo:20260417T103000");
    expect(resolveTimes({ "2": ["11:00", "10:00"] })[2]).toEqual(["10:50", "12:30"]);
    const s = sanitize({ periodTimes: { "1": ["08:50", "10:30"], "2": ["25:00", "26:00"], x: ["01:00", "02:00"] }, theme: "sepia" });
    expect(s.periodTimes).toEqual({ "1": ["08:50", "10:30"] });
    expect(s.theme).toBe("sepia");
    expect(sanitize({ theme: "neon" }).theme).toBe("system");
  });

  it("preserves supported Dusk backgrounds and defaults older or invalid settings to sunset", () => {
    expect(sanitize({ theme: "dusk" }).duskBackground).toBe("sunset");
    expect(sanitize({ theme: "dusk", duskBackground: "rain" }).duskBackground).toBe("rain");
    expect(sanitize({ theme: "light", duskBackground: "morning" }).duskBackground).toBe("morning");
    expect(sanitize({ duskBackground: "https://example.invalid/background.png" }).duskBackground).toBe("sunset");
  });
});

describe("time input", () => {
  it("normalises loose input to HH:MM", () => {
    expect(normalizeTime("920")).toBe("09:20");
    expect(normalizeTime("13:20")).toBe("13:20");
    expect(normalizeTime("1320")).toBe("13:20");
    expect(normalizeTime("25:00")).toBeNull();
    expect(normalizeTime("abc")).toBeNull();
  });
});

describe("import sanitising", () => {
  it("drops unknown fields and bad ids", () => {
    const s = sanitize({ profile: { dept: "09", grade: 2, entryYear: 2025 }, selected: ["J51A", "<script>", 3, "J51A"], view: "後期", earned: { major: 10, bad: -1 }, evil: true });
    expect(s.selected).toEqual(["J51A"]);
    expect(s.view).toBe("後期");
    expect(s.earned).toEqual({ major: 10 });
    expect((s as any).evil).toBeUndefined();
  });
  it("returns an empty state for garbage", () => {
    expect(sanitize("nope").selected).toEqual([]);
  });
});

describe("eligibility of common courses", () => {
  const g = (kind: any, rules: any[], extra: Partial<Course> = {}) =>
    mk("W1", "倫理学", "前期", [[1, 1]], { department: "99", campus: "船橋", grade: 1, eligibility: { kind, rules, flags: [], text: "" }, ...extra });
  it("follows graded rules", () => {
    const c = g("graded", [{ minGrade: 1, maxGrade: 1, depts: ["01", "04", "05", "09"] }, { minGrade: 2, maxGrade: null, depts: null }]);
    expect(eligibleFor(c, "09", 1, "船橋")).toBe("yes");
    expect(eligibleFor(c, "02", 1, "船橋")).toBe("no");
    expect(eligibleFor(c, "02", 3, "船橋")).toBe("yes");
  });
  it("hides other campus, other departments and special classes", () => {
    expect(eligibleFor(g("open", [{ minGrade: null, maxGrade: null, depts: null }], { campus: "駿河台" }), "09", 1, "船橋")).toBe("no");
    expect(eligibleFor(g("depts", [{ minGrade: null, maxGrade: null, depts: ["06", "07", "09"] }]), "08", 1, "船橋")).toBe("no");
    expect(eligibleFor(g("special", []), "09", 1, "船橋")).toBe("no");
  });
  it("puts other 配当年次 behind the 他学年 toggle and flags unknown text", () => {
    expect(eligibleFor(g("open", [{ minGrade: null, maxGrade: null, depts: null }]), "09", 2, "船橋")).toBe("otherGrade");
    expect(eligibleFor(g("unknown", []), "09", 1, "船橋")).toBe("maybe");
    expect(eligibleFor(g("open", [{ minGrade: null, maxGrade: null, depts: null }], { name: "教）教育原論" }), "09", 1, "船橋")).toBe("cert");
  });
});

describe("scope trace", () => {
  it("is flat for a free day and oscillates once per class", () => {
    expect(tracePath(0, 0)).toBe("M0 20 L100 20");
    const ys = tracePath(2, 9).split(/[ML]/).filter(Boolean).map((p) => Number(p.trim().split(" ")[1]));
    expect(Math.min(...ys)).toBeCloseTo(11, 0);
    expect(Math.max(...ys)).toBeCloseTo(29, 0);
  });
});

describe("conflict resolution (緋と方眼 ConflictResolve)", () => {
  const thermo = mk("T", "熱力学Ⅰ", "前期", [[3, 2]]);
  const fluid = mk("F", "流体力学Ⅰ", "前期", [[3, 2]]);
  const fluidFri = mk("F2", "流体力学Ⅰ", "前期", [[5, 4]]);
  const fluidBusy = mk("F3", "流体力学Ⅰ", "前期", [[1, 1]]);
  const mon1 = mk("M", "線形代数", "前期", [[1, 1]]);
  const all = [thermo, fluid, fluidFri, fluidBusy, mon1];
  const req = (c: Course) => c.id === "T";

  it("puts a clash-free move first and keeps the required course", () => {
    const opts = resolveOptions(thermo, fluid, all, [thermo, fluid, mon1], "前期", () => true, req);
    expect(opts[0]).toMatchObject({ kind: "move", from: fluid, to: fluidFri });
    expect(opts[1]).toMatchObject({ kind: "keep", keep: thermo, dropRequired: false });
    expect(opts[2]).toMatchObject({ kind: "keep", keep: fluid, dropRequired: true });
  });

  it("offers no move when every other section clashes or is not takeable", () => {
    const opts = resolveOptions(thermo, fluid, all, [thermo, fluid, mon1], "前期", (c) => c.id !== "F2", req);
    expect(opts.map((o) => o.kind)).toEqual(["keep", "keep"]);
  });

  it("formats slots in the design's wording", () => {
    expect(slotText([{ day: 5, period: 4 }])).toBe("金曜 4限");
    expect(slotText([{ day: 2, period: 3 }, { day: 2, period: 4 }])).toBe("火曜 3・4限");
  });

  it("categorises courses into the five design categories", () => {
    expect(categoryOf(mk("x", "英語ⅢA", "前期", []))).toBe("lang");
    expect(categoryOf(mk("x", "電子工学実験Ⅰ", "前期", []))).toBe("lab");
    expect(categoryOf(mk("x", "電子回路Ⅰ", "前期", []), { group: "major", required: true })).toBe("core");
    expect(categoryOf(mk("x", "電子物性", "前期", []), { group: "major", required: false })).toBe("elective");
    expect(categoryOf(mk("x", "倫理学", "前期", [], { syllabusDepartment: "99" }))).toBe("general");
  });
});

describe("grades / GPA (日本大学の成績評価)", () => {
  const req = {
    entryYear: 2025, department: { code: "09", name: "電子工学科" }, verified: false, source: { url: "", title: "", pages: [] }, totalCredits: 126,
    groups: [{ id: "major", label: "専門教育科目", minCredits: 86, page: 74, parent: null }, { id: "liberal", label: "教養教育科目", minCredits: 16, page: 74, parent: null }, { id: "liberal.g1", label: "多文化と社会の理解（Ⅰ群）", parent: "liberal", minCredits: 6, page: 74 }],
    courses: [
      { name: "回路理論Ⅰ", credits: 2, year: 1, required: true, group: "major", page: 75 },
      { name: "電磁気学Ⅰ", credits: 2, year: 1, required: true, group: "major", page: 75 },
      { name: "倫理学", credits: 2, year: 1, required: false, group: "liberal.g1", page: 75 },
      { name: "電子回路Ⅰ", credits: 2, year: 2, required: true, group: "major", page: 75 },
    ],
  } as unknown as Requirements;

  it("computes GPA with D/E in the denominator and N excluded", () => {
    const s = summarize({
      [gradeKey("回路理論Ⅰ")]: { name: "回路理論Ⅰ", credits: 2, grade: "S" },
      [gradeKey("電磁気学Ⅰ")]: { name: "電磁気学Ⅰ", credits: 2, grade: "D" },
      [gradeKey("倫理学")]: { name: "倫理学", credits: 2, grade: "B" },
      [gradeKey("留学認定")]: { name: "留学認定", credits: 4, grade: "N" },
    }, req);
    expect(s.gpa).toBe(2); // (4*2 + 0*2 + 2*2) / 6
    expect(s.earned).toBe(8); // S + B + N
    expect(s.earnedByGroup).toEqual({ major: 2, "liberal.g1": 2 });
    expect(s.earnedUnmatched).toBe(4);
    expect(s.failedRequired.map((r) => r.name)).toEqual(["電磁気学Ⅰ"]);
  });

  it("labels groups for tags", () => {
    expect(groupTag(req.courses[2], req)).toBe("教養 Ⅰ群");
    expect(groupTag(req.courses[0], req)).toBe("専門");
  });

  it("plans required courses for the grade plus failed ones, avoiding clashes", () => {
    const own = mk("J1", "電子回路Ⅰ", "前期", [[4, 2]]);
    const retakeBusy = mk("J2", "電磁気学Ⅰ", "前期", [[4, 2]]);
    const retakeFree = mk("J3", "電磁気学Ⅰ", "後期", [[1, 1]]);
    const plan = planRequired(req, [own, retakeBusy, retakeFree], [], 2, "09", () => true, new Set([gradeKey("回路理論Ⅰ")]), new Set([gradeKey("電磁気学Ⅰ")]));
    expect(plan.add.map((c) => c.id).sort()).toEqual(["J1", "J3"]);
    expect(plan.missing).toEqual([]);
  });

  it("does not add a required course whose every section clashes", () => {
    const busy = mk("X", "他の科目", "前期", [[4, 2]]);
    const only = mk("J1", "電子回路Ⅰ", "前期", [[4, 2]]);
    const plan = planRequired(req, [only], [busy], 2, "09", () => true, new Set(), new Set());
    expect(plan.add).toEqual([]);
    expect(plan.clashing.map((r) => r.name)).toEqual(["電子回路Ⅰ"]);
  });
});

describe("履修届確認表 import", () => {
  // 実際の表の書式をまねたダミー（個人情報は含めない）
  const sample = `履修届確認表 2026/11/28
学部:理工学部 学年:2年 学生番号:0000 氏名:TEST
(前期)J31D:電磁気学Ⅰ及び演習{2}[未来]<教員A>③【船】↓連続2時限
(後期)J31G:電磁気学Ⅱ及び演習{2}[未来]<教員A>③【船】
（前期）P41I：英語ⅡA<教員B>①【船】
(年間)J43C:電子工学実験Ⅱ{1}[未来]<教員C>④【船】↓連続2時限
(前期)J31D:電磁気学Ⅰ及び演習  重複は 1 回だけ
抽選結果 前期 月 1 X99Z 心理学`;

  it("extracts only codes that follow a term marker, once each", () => {
    expect(parseCodes(sample)).toEqual(["J31D", "J31G", "P41I", "J43C"]);
  });

  it("reads codes from the URL hash and drops junk", () => {
    expect(codesFromHash("#import=J31D,P41I,bad,J31D")).toEqual(["J31D", "P41I"]);
    expect(codesFromHash("#other")).toBeNull();
  });

  it("builds a bookmarklet that only carries codes", () => {
    const b = decodeURIComponent(bookmarklet("https://example.invalid/app/"));
    expect(b.startsWith("javascript:")).toBe(true);
    expect(b).toContain("#import=");
    expect(b).not.toMatch(/学生番号|氏名|fetch|XMLHttpRequest/);
  });
});

describe("4 年計画", () => {
  it("migrates old data: selected becomes the enrolled grade's plan", () => {
    const s = sanitize({ profile: { dept: "09", grade: 2, entryYear: 2025 }, selected: ["J22D"] });
    expect(viewGradeOf(s)).toBe(2);
    expect(allPlans(s)).toEqual({ 2: ["J22D"] });
  });

  it("switching grade keeps each year's timetable separate", () => {
    let s = sanitize({ profile: { dept: "09", grade: 2, entryYear: 2025 }, selected: ["J22D"] });
    s = switchPlan(s, 3);
    expect(s.selected).toEqual([]);
    s = { ...s, selected: ["J31D"] };
    s = switchPlan(s, 1);
    expect(s.selected).toEqual([]);
    s = switchPlan(s, 2);
    expect(s.selected).toEqual(["J22D"]);
    expect(allPlans(s)).toEqual({ 2: ["J22D"], 3: ["J31D"] });
    // 保存して読み戻しても同じ
    expect(allPlans(sanitize(JSON.parse(JSON.stringify(s))))).toEqual({ 2: ["J22D"], 3: ["J31D"] });
  });
});

describe("今学期の科目一覧", () => {
  const mk = (id: string, name: string, day: number, period: number, campus = "船橋"): Course =>
    ({ id, name, slots: [{ day, period }], credits: 2, campus, department: "09", syllabusDepartment: "09", teachers: ["T " + id], term: "前期" }) as any;
  it("groups sections of the same course and counts distinct times", () => {
    const cat = buildCatalog([mk("A1", "論理回路", 2, 2), mk("A2", "論理回路", 4, 3, "駿河台"), mk("B1", "電気計測", 1, 4)], () => undefined, null);
    const all = [...cat.values()].flat();
    const lr = all.find((e) => e.name === "論理回路")!;
    expect(lr.sections.map((c) => c.id)).toEqual(["A1", "A2"]);
    expect(lr.distinctTimes).toBe(2);
    expect(all.find((e) => e.name === "電気計測")!.distinctTimes).toBe(1);
  });
});

describe("試験・オンラインの目印", () => {
  it("guesses exam sessions from the syllabus text", () => {
    expect(examOf("理解度確認テスト及び、その解説を行う．")).toBe("exam");
    expect(examOf("期末試験")).toBe("exam");
    expect(examOf("小テストと問題の解説（２）")).toBe("quiz");
    expect(examOf("微分積分学Ⅰの平常試験問題の解説および類題の演習")).toBeNull();
    expect(examOf("理解度確認テストに向け、復習を行う")).toBeNull();
    expect(examOf("「テスト形式」による総復習")).toBeNull();
    expect(examOf("自宅中間テスト第1回～12回の解説")).toBeNull();
  });

  const c = {
    id: "J22D",
    name: "論理回路",
    sessions: [
      { no: 13, kind: "regular", date: "2026-11-24", mode: "face", content: "期末試験" },
      { no: 14, kind: "regular", date: "2026-12-01", mode: "online", content: "まとめ" },
      { no: 15, kind: "regular", date: "2026-12-08", mode: "face", content: "期末試験" },
    ],
  } as any;

  it("shows the next online class and an exam within two weeks", () => {
    const a = upcoming(c, "2026-11-28", {});
    expect(a.map((x) => `${x.kind}@${x.date}`)).toEqual(["exam@2026-12-08", "online@2026-12-01"]);
    expect(upcoming(c, "2026-11-10", {}).map((x) => x.kind)).toEqual(["exam"]); // 14 日後ちょうどの試験は出す
    expect(upcoming(c, "2026-11-01", {}).map((x) => x.kind)).toEqual([]); // 3 週間以上先は出さない
  });

  it("lets the user override either flag and undo it", () => {
    let m = toggleMark({}, c, c.sessions[1], "online"); // オンライン → 対面
    m = toggleMark(m, c, c.sessions[1], "exam"); // 試験を追加
    expect(m).toEqual({ "J22D@2026-12-01": { online: false, exam: true } });
    expect(upcoming(c, "2026-11-28", m).map((x) => `${x.kind}@${x.date}`)).toEqual(["exam@2026-12-01"]);
    m = toggleMark(toggleMark(m, c, c.sessions[1], "online"), c, c.sessions[1], "exam");
    expect(m).toEqual({});
  });
});

describe("課題・休講・メモ", () => {
  const c = { id: "J22D", name: "論理回路", sessions: [
    { no: 1, kind: "regular", date: "2026-12-01", mode: "face", content: "順序回路" },
    { no: 2, kind: "regular", date: "2026-12-08", mode: "face", content: "まとめ" },
  ] } as any;
  it("adds a task, a cancellation and a note, and removes them", () => {
    let m = toggleMark({}, c, c.sessions[1], "task");
    m = setNote(m, c, c.sessions[1], "  レポート第3回を提出  ");
    m = toggleMark(m, c, c.sessions[0], "cancel");
    const a = upcoming(c, "2026-11-28", m);
    expect(a.map((x) => `${x.kind}@${x.date}`)).toEqual(["cancel@2026-12-01", "note@2026-12-08"]);
    expect(upcoming(c, "2026-12-01", m).some((x) => x.kind === "task")).toBe(true);
    expect(a.find((x) => x.kind === "note")!.text).toBe("レポート第3回を提出");
    m = setNote(toggleMark(toggleMark(m, c, c.sessions[1], "task"), c, c.sessions[0], "cancel"), c, c.sessions[1], "");
    expect(m).toEqual({});
  });
  it("keeps notes through save and load", () => {
    const s = sanitize({ marks: { "J22D@2026-12-08": { task: true, note: "x".repeat(500) }, "bad key": { task: true } } });
    expect(Object.keys(s.marks)).toEqual(["J22D@2026-12-08"]);
    expect(s.marks["J22D@2026-12-08"].note!.length).toBe(200);
  });
});

describe("精密機械工学科 2025 の卒業要件", () => {
  const req = precisionReq as any;
  it("has 系列 groups under 専門 and the 必修 total matches 20 credits", () => {
    expect(req.groups.filter((g: any) => g.parent === "major").map((g: any) => g.label)).toEqual(["基礎系列", "力学系列", "電気系列", "計測・制御系列", "機械系列"]);
    const must = req.courses.filter((c: any) => c.required && c.group === "major").reduce((s: number, c: any) => s + c.credits, 0);
    expect(must).toBe(20);
  });
  it("counts earned credits of courses that sit directly in 専門 even though it has child groups", () => {
    const ids = inputGroups(req).map((g) => g.id);
    expect(ids).toContain("major");
    expect(ids).toContain("major.series.mechanics");
    const p = progress(req, [], { major: 10, "major.series.mechanics": 4 });
    expect(p.earnedTotal).toBe(14);
    expect(p.groups.find((g) => g.group.id === "major")!.earned).toBe(14);
  });
  it("tags series courses as 選択必修 with the series name", () => {
    const rc = req.courses.find((c: any) => c.name === "工業力学I");
    expect(groupTag(rc, req)).toBe("選択必修 力学系列");
  });
});

describe("screenshot import", () => {
  // 薄い背景に角丸でない白／青のマスを 5 列 × 4 行描いた合成画像（実際の写真は使わない）
  function fake(): { width: number; height: number; data: Uint8ClampedArray } {
    const W = 600, H = 900;
    const d = new Uint8ClampedArray(W * H * 4);
    const put = (x: number, y: number, [r, g, b]: number[]) => { const i = (y * W + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, [239, 246, 254]);
    for (let c = 0; c < 5; c++) for (let r = 0; r < 4; r++) {
      const x0 = 60 + c * 105, y0 = 150 + r * 170, blue = (c + r) % 2 === 0;
      for (let y = y0; y < y0 + 160; y++) for (let x = x0; x < x0 + 97; x++) put(x, y, blue ? [194, 220, 253] : [255, 255, 255]);
      if (blue) for (let y = y0 + 40; y < y0 + 60; y++) for (let x = x0 + 20; x < x0 + 70; x++) if ((x + y) % 3) put(x, y, [30, 40, 60]);
    }
    return { width: W, height: H, data: d };
  }
  it("finds the day × period grid and which cells have text", () => {
    const px = fake();
    const g = detectGrid(px)!;
    expect(g.cols.length).toBe(5);
    expect(g.rows.length).toBe(4);
    expect(Math.abs(g.cols[0].start - 60)).toBeLessThan(4);
    expect(Math.abs(g.cols[0].end - 157)).toBeLessThan(4);
    expect(Math.abs(g.rows[1].start - 320)).toBeLessThan(4);
    expect(Math.abs(g.rows[1].end - 480)).toBeLessThan(4);
    const ink = (c: number, r: number) => inkRatio(px, g.cols[c].start + 5, g.rows[r].start + 5, g.cols[c].end - 5, g.rows[r].end - 5);
    expect(ink(0, 0)).toBeGreaterThan(0.01);
    expect(ink(1, 0)).toBe(0);
  });
  it("reads headers, periods and cells", () => {
    expect(dayOf("ヘー 一\n金\n")).toBe(5);
    expect(dayOf("ーー")).toBeNull();
    expect(periodOf("1\n09:00\n10:40")).toBe(1);
    expect(periodOf("09:00\n|\n10:40", { 1: "09:00", 2: "10:50" })).toBe(1);
    expect(periodOf("10:50\n|\n12:30", { 1: "09:00", 2: "10:50" })).toBe(2);
    expect(sequence([1, 2, null, 4, 5, null], 1)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(sequence([null, null], 1)).toEqual([1, 2]);
    expect(headerInfo("19:53\n2025 年 1 学期\n月 火")).toEqual({ year: 2025, term: "前期" });
    expect(headerInfo("2024年度 後期")).toEqual({ year: 2024, term: "後期" });
    expect(parseCell("電子工学\nインセンティ\nブ\n1141\n")).toEqual({ name: "電子工学インセンティブ", rooms: ["1141"] });
    expect(parseCell("基礎物理\n実験\n144\n").name).toBe("基礎物理実験");
    expect(parseCell("スポーツ\nトレーニ\nング\n未登録").name).toBe("スポーツトレーニング");
    expect(parseCell("日 本 語\nオン ラバ …\n").name).toBe("日本語");
    expect(parseCell("スポ ー ツ\n2\nスポ ー…\n").name).toBe("スポーツ2");
    expect(similarity("英語IA", "英語ⅠA")).toBe(1);
    expect(similarity("英語2A", "英語ⅡA")).toBe(1);
    expect(similarity("英語IIA", "英語ⅡA")).toBe(1);
    expect(similarity("スポーツII", "スポーツⅡ")).toBe(1);
    expect(similarity("数学演習", "数学演習Ⅰ")).toBeGreaterThan(0.8);
  });
  it("matches cells against courses at that slot, flags moved ones, merges 2-period labs", () => {
    const all = [
      mk("E1", "英語ⅠA", "前期", [[1, 4]], { room: "1233" }),
      mk("E2", "英語ⅠA", "前期", [[1, 4]], { room: "1234" }),
      mk("L", "電子工学実験Ⅰ", "前期", [[4, 3], [4, 4]]),
      mk("M", "回路理論のための基礎数学", "前期", [[3, 5]]),
      mk("X", "英語ⅠA", "後期", [[1, 4]]),
    ];
    const ms = matchCells(
      [
        { day: 1, period: 4, text: "英語IA\n1234" },
        { day: 4, period: 3, text: "電子工学\n実験I\n1102" },
        { day: 4, period: 4, text: "電子工学\n実験I\n1102" },
        { day: 2, period: 5, text: "回路理論の\nための\n基礎数学\n1022" },
        { day: 5, period: 1, text: "謎の科目\n999" },
      ],
      all,
      "前期",
    );
    expect(ms[0].course?.id).toBe("E2"); // 教室番号が合う方
    expect(ms[3].course?.id).toBe("M");
    expect(ms[3].moved).toBe(true);
    expect(ms[4].course).toBeNull();
    expect(chosenIds(ms)).toEqual(["E2", "L", "M"]);
  });
  it("guesses the plan grade from the screenshot year", () => {
    expect(gradeForYear(2025, 2026, 2)).toBe(1);
    expect(gradeForYear(2026, 2026, 2)).toBe(2);
    expect(gradeForYear(2019, 2026, 2)).toBeNull();
    expect(gradeForYear(null, 2026, 2)).toBeNull();
  });
});

describe("unscheduled (on-demand) courses", () => {
  it("keeps 土6・教室0000 placeholders out of the grid and conflicts", () => {
    const a = mk("Z1", "日本語Ⅱ(留）", "後期", [[6, 6]], { room: "0000" });
    const b = mk("Z2", "日本の文化(留）", "後期", [[6, 6]], { room: "0000" });
    const real = mk("S", "土曜の授業", "後期", [[6, 6]], { room: "1431" });
    expect(isUnscheduled(a)).toBe(true);
    expect(isUnscheduled(real)).toBe(false);
    expect(buildCells([a, b], "後期").size).toBe(0);
    expect(findConflicts([a, b])).toEqual([]);
    const ms = matchCells([{ day: 4, period: 6, text: "日本語\nオンラ…" }], [a, b], "後期");
    expect(ms[0].course?.id).toBe("Z1");
    expect(ms[0].moved).toBe(false);
  });
});

describe("custom courses", () => {
  it("sanitizes and survives a save/load round trip", () => {
    const raw = [
      { id: "my:abc123", name: " スポーツトレーニング ", term: "前期", slots: [{ day: 5, period: 2 }, { day: 9, period: 1 }], room: null, credits: 1 },
      { id: "J11A", name: "偽物", term: "前期", slots: [] },
      { id: "my:x", name: "", term: "後期", slots: [] },
    ];
    const cs = sanitizeCustom(raw);
    expect(cs).toEqual([{ id: "my:abc123", name: "スポーツトレーニング", term: "前期", slots: [{ day: 5, period: 2 }], room: null, credits: 1 }]);
    const st = sanitize({ selected: ["J11A", "my:abc123", "bad id!"], custom: raw, plans: { 1: ["my:abc123"] } });
    expect(st.selected).toEqual(["J11A", "my:abc123"]);
    expect(st.plans["1"]).toEqual(["my:abc123"]);
    expect(st.custom.length).toBe(1);
    const c = customToCourse(cs[0]);
    expect(buildCells([c], "前期").get("5-2")?.[0].name).toBe("スポーツトレーニング");
  });
});

describe("履修届確認表 from an earlier year", () => {
  // 前年度の表の書式をまねたダミー（教員名・個人情報なし）
  const old = `(前期隔週)J21A:自主創造の基礎[前期隔週](グループ01)<教員A>②【船】↓連続2時限
(後期)Q23E:経済学[I群]<教員B>②【船】
(年間隔週)P53P:基礎物理学実験[年間隔週]<教員C>②【船】↓連続2時限
(後期)S16B:日本の文化(留)★<教員D>②【船】
(前期)J11A:電子工学インセンティブ[未来]<教員E>②【船】`;
  const all = [
    mk("J21A", "電磁波工学", "前期", [[2, 1]]),
    mk("O22A", "自主創造の基礎", "前期", [[2, 2]]),
    mk("Q23E", "哲学", "後期", [[2, 3]]),
    mk("Q23D", "経済学", "後期", [[2, 3]]),
    mk("P53P", "基礎化学実験", "年間", [[5, 3], [5, 4]]),
    mk("P53O", "基礎物理学実験", "年間", [[5, 3], [5, 4]]),
    mk("Z01I", "日本の文化(留）", "後期", [[6, 6]], { room: "0000" }),
    mk("J11A", "電子工学インセンティブ", "前期", [[1, 1]]),
  ];
  const byId = new Map(all.map((c) => [c.id, c]));
  it("reads code, term, name and 連続 span", () => {
    const es = parseEntries(old);
    expect(es.map((e) => [e.code, e.term, e.name, e.span ?? 1])).toEqual([
      ["J21A", "前期", "自主創造の基礎", 2],
      ["Q23E", "後期", "経済学", 1],
      ["P53P", "年間", "基礎物理学実験", 2],
      ["S16B", "後期", "日本の文化(留)", 1],
      ["J11A", "前期", "電子工学インセンティブ", 1],
    ]);
  });
  it("does not trust a reused code when the name differs", () => {
    const rs = resolveEntries(parseEntries(old), all, byId);
    expect(rs.map((r) => [r.entry.code, r.course?.id ?? null, r.how])).toEqual([
      ["J21A", "O22A", "moved"],
      ["Q23E", "Q23D", "renamed"],
      ["P53P", "P53O", "renamed"],
      ["S16B", "Z01I", "renamed"],
      ["J11A", "J11A", "code"],
    ]);
  });
  it("carries names through the bookmarklet hash", () => {
    const es = entriesFromHash("#import=S16B~" + encodeURIComponent("日本の文化(留)") + "~" + encodeURIComponent("後期") + "~,J43B~" + encodeURIComponent("電子工学実験Ⅰ") + "~" + encodeURIComponent("年間") + "~2,J11A");
    expect(es).toEqual([
      { code: "S16B", name: "日本の文化(留)", term: "後期" },
      { code: "J43B", name: "電子工学実験Ⅰ", term: "年間", span: 2 },
      { code: "J11A", name: "", term: "" },
    ]);
  });
  it("bookmarklet script collects the same entries from page text", () => {
    const js = decodeURIComponent(bookmarklet("https://x.invalid/").slice("javascript:".length));
    let opened = "";
    const fn = new Function("document", "window", "location", "alert", js);
    fn({ body: { innerText: "氏名:TEST 学生番号:0000\n" + old } }, { open: (u: string) => ((opened = u), {}) }, {}, () => {});
    expect(entriesFromHash(opened.slice(opened.indexOf("#")))).toEqual(parseEntries(old));
    expect(opened).not.toContain("TEST");
  });
});

describe("current session", () => {
  const ses = (no: number, date: string) => ({ no, kind: "regular" as const, date, mode: "face" as const, content: `第${no}回の内容` });
  const c = mk("A", "回路理論Ⅱ", "後期", [[2, 2]], { sessions: [ses(8, "2026-11-17"), ses(9, "2026-11-24"), ses(10, "2026-12-01")] });
  it("picks today's, else the next, else the last session", () => {
    expect(currentSession(c, "2026-11-24")).toMatchObject({ when: "today", s: { no: 9 } });
    expect(currentSession(c, "2026-11-28")).toMatchObject({ when: "next", s: { no: 10 } });
    expect(currentSession(c, "2027-01-30")).toMatchObject({ when: "last", s: { no: 10 } });
    expect(currentSession(mk("B", "x", "後期", [[1, 1]]), "2026-11-28")).toBeNull();
  });
});

describe("evaluation breakdown", () => {
  it("re-reads 「○○」：N点 lines when the stored parts don't add up, ignoring pass conditions", () => {
    const c = mk("E", "電子物性工学", "後期", [[1, 2]], {
      evaluation: {
        text: "「小テスト」：20点\n「自宅中間テスト」：40点\n「理解度確認テスト」：40点\nただし、「小テスト」の正答率が30％未満の場合、成績は「D」となる。",
        parts: [{ label: "「小テスト」の正答率が", percent: 30, category: "quiz" }],
        tags: [],
      },
    });
    const r = evalParts(c);
    expect(r.complete).toBe(true);
    expect(r.parts.map((p) => [p.label, p.percent, p.category])).toEqual([
      ["小テスト", 20, "quiz"],
      ["自宅中間テスト", 40, "exam"],
      ["理解度確認テスト", 40, "exam"],
    ]);
  });
  it("keeps good parts and flags unreadable ones as incomplete", () => {
    const ok = mk("F", "x", "後期", [[1, 1]], { evaluation: { text: "", parts: [{ label: "試験", percent: 100, category: "exam" }], tags: [] } });
    expect(evalParts(ok).complete).toBe(true);
    const bad = mk("G", "x", "後期", [[1, 1]], { evaluation: { text: "総合的に評価する", parts: [], tags: [] } });
    expect(evalParts(bad).complete).toBe(false);
  });
});

describe("group-rotation labs", () => {
  const th = (no: number) => ({ no, kind: "regular" as const, date: null, mode: "face" as const, content: `●テーマ${no}:測定` });
  it("detects labs by name or テーマN plans, and respects the user's override", () => {
    expect(isRotation(mk("L", "電子工学実験Ⅱ", "年間", [[4, 3]]))).toBe(true);
    expect(isRotation(mk("T", "自主創造の基礎２", "前期", [[1, 1]], { sessions: [th(1), th(2), th(3)] }))).toBe(true);
    expect(isRotation(mk("K", "回路理論Ⅱ", "後期", [[2, 2]]))).toBe(false);
    expect(isRotation(mk("L", "電子工学実験Ⅱ", "年間", [[4, 3]]), { L: false })).toBe(false);
    expect(sanitize({ rotation: { J23A: true, "bad key!": true, J11A: "yes" } }).rotation).toEqual({ J23A: true });
  });
});

describe("攻略（strategy）", () => {
  const ev = (text: string, parts: { label: string; percent: number; category: string }[] = []) => ({ evaluation: { text, parts, tags: [] } });
  const exam70 = mk("S1", "電磁気学Ⅱ", "後期", [[1, 1]], ev("平常点30%、定期試験70%で評価する。", [
    { label: "平常点", percent: 30, category: "attendance" },
    { label: "定期試験", percent: 70, category: "exam" },
  ]));

  it("試験以外を満点にしたとき、試験で要る得点率", () => {
    const s = strategyOf(exam70);
    expect(s.complete).toBe(true);
    expect(s.examPct).toBe(70);
    // C: (60-30)/70 = 42.9%、A: (80-30)/70 = 71.4%、S: (90-30)/70 = 85.7%
    expect(s.examNeed.map((x) => x.need)).toEqual([42.9, 71.4, 85.7]);
  });

  it("試験のない科目は need が null（平均で判定）、届くなら 0", () => {
    const rep = mk("S2", "設計演習", "前期", [[2, 3]], ev("", [{ label: "レポート", percent: 100, category: "report" }]));
    expect(strategyOf(rep).examNeed.every((x) => x.need === null)).toBe(true);
    const light = mk("S3", "概論", "前期", [[2, 3]], ev("", [{ label: "出席・平常点", percent: 70, category: "attendance" }, { label: "期末試験", percent: 30, category: "exam" }]));
    expect(strategyOf(light).examNeed[0].need).toBe(0); // 合格は平常点だけで届く
  });

  it("原文から合否の条件の文だけを抜き出す（内訳だけの文は拾わない）", () => {
    const text = "平常試験の結果(50%)と出席・レポート及び小テスト(50%)\n授業回数の1/3以上欠席した場合は評価対象外とし、遅刻ついては3回で欠席1回とみなす。\n原則として毎週課される課題の全てを提出することが単位取得条件となる。\nなお、課題の提出率が6割未満の場合は成績評価の対象としない。\n100点満点に換算して60点以上を合格とする。";
    const cs = conditionsOf(text);
    expect(cs.map((x) => x.kind)).toEqual(["attendance", "submission", "score"]);
    expect(cs[0].text).toContain("1/3以上欠席");
  });

  it("重点：必修・出席の配点・出席の条件なら「出席が効く」、出席が配点にない科目は決め手の項目", () => {
    expect(focusOf(exam70, true)).toMatchObject({ kind: "attend", reasons: ["required", "weight"] });
    const examOnly = mk("S4", "数学", "前期", [[1, 2]], ev("期末試験100%", [{ label: "期末試験", percent: 100, category: "exam" }]));
    expect(focusOf(examOnly, false)).toMatchObject({ kind: "score", decider: { by: "test", pct: 100 } });
    // 電子物性工学：小テスト 20 + 中間テスト 40 + 理解度確認テスト 40 → 試験が決め手 100%（最大の 1 項目ではなく合計で見る）
    const tests = mk("S7", "電子物性工学", "後期", [[1, 2]], ev("", [
      { label: "小テスト", percent: 20, category: "quiz" },
      { label: "自宅中間テスト", percent: 40, category: "exam" },
      { label: "理解度確認テスト", percent: 40, category: "exam" },
    ]));
    expect(focusOf(tests, false)).toMatchObject({ kind: "score", decider: { by: "test", pct: 100 } });
    const reps = mk("S8", "設計", "後期", [[1, 2]], ev("", [{ label: "課題", percent: 60, category: "report" }, { label: "平常点", percent: 10, category: "attendance" }, { label: "試験", percent: 30, category: "exam" }]));
    expect(focusOf(reps, false)).toMatchObject({ kind: "score", weight: 10, decider: { by: "report", pct: 60 } });
    const rule = mk("S5", "演習", "前期", [[1, 3]], ev("授業を5回以上欠席した場合は成績評価の対象外とします。期末試験100%", [{ label: "期末試験", percent: 100, category: "exam" }]));
    expect(focusOf(rule, false)).toMatchObject({ kind: "attend", reasons: ["rule"] });
    expect(focusOf(mk("S6", "不明", "前期", [[1, 4]]), false)).toBeNull();
  });

  it("配点が読めない科目は、評価に使うと書かれているものを出てくる順に挙げる", () => {
    expect(mentionsOf("*成績評価の20%にTOEIC L&R IP のスコアが反映されます。小テストと期末試験、課題の提出状況で評価する。")).toEqual(["TOEIC のスコア", "小テスト", "試験", "レポート・課題"]);
    expect(mentionsOf("")).toEqual([]);
  });
});

describe("成績評価の内訳", () => {
  it("「成績評価の 20%」のような項目名でない語は内訳から外す（英語ⅡB）", () => {
    const c = mk("Q32A", "英語ⅡB", "後期", [[3, 2]], { evaluation: { text: "", tags: [], parts: [
      { label: "宿題", percent: 10, category: "report" },
      { label: "小テスト", percent: 60, category: "quiz" },
      { label: "授業点", percent: 10, category: "attendance" },
      { label: "TOEIC", percent: 20, category: "other" },
      { label: "成績評価の", percent: 20, category: "other" },
    ] } });
    const { parts, complete } = evalParts(c);
    expect(complete).toBe(true);
    expect(parts.map((p) => p.label)).toEqual(["宿題", "小テスト", "授業点", "TOEIC"]);
  });
});

describe("科目ごとの目標と予測 GPA", () => {
  it("目標を決めた科目だけを単位で重み付けして平均する", () => {
    const r = predictGpa([
      { credits: 4, goal: "S" },
      { credits: 2, goal: "B" },
      { credits: 2, goal: null },
    ]);
    expect(r).toEqual({ gpa: 3.33, credits: 6, set: 2, total: 3 });
  });
  it("目標がまだ無ければ GPA は null、単位 0 の科目は数えない", () => {
    expect(predictGpa([{ credits: 2, goal: null }, { credits: 0, goal: "S" }])).toEqual({ gpa: null, credits: 0, set: 0, total: 1 });
    expect(predictGpa([])).toEqual({ gpa: null, credits: 0, set: 0, total: 0 });
  });
  it("通算 GPA は合算した単位と評価点から最後に丸める", () => {
    const grades: Grades = { 数学: { name: "数学", credits: 2, grade: "C" } };
    expect(cumulativeGpa(grades, [
      { name: "物理", credits: 5, goal: "B" },
      { name: "英語", credits: 1, goal: "C" },
    ])).toBe(1.63); // (2 + 10 + 1) / 8
  });
  it("通算 GPA では再履修の目標で不合格の成績を置き換え、同じ科目は一度だけ数える", () => {
    const grades: Grades = {
      [gradeKey("回路理論Ⅰ")]: { name: "回路理論Ⅰ", credits: 2, grade: "D" },
      物理: { name: "物理", credits: 2, grade: "B" },
      留学認定: { name: "留学認定", credits: 4, grade: "N" },
    };
    expect(cumulativeGpa(grades, [
      { name: "回路理論 I", credits: 2, goal: "A" },
      { name: "回路理論Ⅰ", credits: 2, goal: "A" },
      { name: "物理", credits: 2, goal: "S" },
      { name: "留学認定", credits: 4, goal: "S" },
      { name: "英語", credits: 2, goal: "S" },
    ])).toBe(3); // (6 + 4 + 8) / 6
    expect(grades[gradeKey("回路理論Ⅰ")].grade).toBe("D");
  });
  it("GPA 対象の実績と予測に使える目標がそろうときだけ通算 GPA を出す", () => {
    const grades: Grades = { 数学: { name: "数学", credits: 2, grade: "B" } };
    const targets = [{ name: "数学", credits: 2, goal: "S" as const }];
    expect(cumulativeGpa({}, targets)).toBeNull();
    expect(cumulativeGpa(grades, targets)).toBeNull();
    expect(cumulativeGpa(grades, [{ name: "英語", credits: 2, goal: null }])).toBeNull();
  });
});

describe("英語シラバスの訳", () => {
  const mkc = (objectives: string, sessions: string[] = []) => ({ ...mk("X1", "English Communication Ⅰ", "前期", [[1, 1]]), objectives, sessions: sessions.map((content, i) => ({ no: i + 1, kind: "regular" as const, date: null, mode: "face" as const, content })) });
  it("本文が英語の授業だけを判定する", () => {
    const en = "The aim of this course is to develop practical communication skills. ".repeat(20);
    expect(isEnglishCourse(mkc(en))).toBe(true);
    expect(isEnglishCourse(mkc("電気回路の基礎を学ぶ。".repeat(30) + "Circuit"))).toBe(false);
    expect(isEnglishCourse(mkc(""))).toBe(false);
  });
  it("ハッシュは空白のゆれを吸収し、辞書にない文は原文のまま返す", () => {
    expect(hashText("Week 1 —  Talk\n 1")).toBe(hashText(" Week 1 — Talk 1"));
    expect(hashText("a")).not.toBe(hashText("b"));
    const tr = translator({ [hashText("Hello world")]: "你好，世界" });
    expect(tr("Hello  world")).toBe("你好，世界");
    expect(tr("Unknown")).toBe("Unknown");
  });
  it("同梱の訳は空でなく、キーは原文ハッシュの形", () => {
    const keys = Object.keys(SYLLABUS_ZH);
    expect(keys.length).toBeGreaterThan(150);
    for (const k of keys) {
      expect(k).toMatch(/^[0-9a-f]{8,14}$/);
      expect(SYLLABUS_ZH[k].trim().length).toBeGreaterThan(0);
    }
  });
});

describe("今学期の科目一覧：在籍キャンパスを上に", () => {
  const c = (id: string, name: string, campus: string, day: number) => mk(id, name, "前期", [[day, 1]], { campus });
  it("在籍キャンパスの科目が先、別キャンパスだけの科目はその下。同じ科目は在籍キャンパスのクラスが先", () => {
    const courses = [c("A1", "物理学演習", "駿河台", 1), c("B1", "電磁気学", "駿河台", 2), c("B2", "電磁気学", "船橋", 3), c("C1", "化学実験", "船橋", 5)];
    const cat = buildCatalog(courses, () => undefined, null, "船橋");
    const all = [...cat.values()].flat();
    expect(all.map((e) => [e.name, e.away])).toEqual([
      ["電磁気学", false],
      ["化学実験", false],
      ["物理学演習", true],
    ]);
    expect(all.find((e) => e.name === "電磁気学")!.sections.map((s) => s.id)).toEqual(["B2", "B1"]);
    // 在籍キャンパスが分からなければ並びは変えない
    const none = [...buildCatalog(courses, () => undefined, null, null).values()].flat();
    expect(none.every((e) => !e.away)).toBe(true);
  });
});

describe("成績評価の「重要なもの」（自分で選ぶ）", () => {
  it("選んだものは自動判定より優先し、外すと自動判定に戻る", async () => {
    const { withPick } = await import("./strategy");
    const auto = { kind: "score", decider: { by: "test", pct: 60, label: "" }, weight: 0 } as const;
    expect(withPick(auto, "report")).toEqual({ kind: "pick", emph: "report", auto });
    expect(withPick(auto, null)).toBe(auto);
  });
  it("保存データは知っている選択肢だけ読み込む", () => {
    const s = sanitize({ emph: { 電磁気学: "quiz", 英語: "bogus", "": "exam" } });
    expect(s.emph).toEqual({ 電磁気学: "quiz" });
  });
});
