import { describe, expect, it, vi } from "vitest";
import { classifyCanvas, inWindow, matchCourse, weekEnd, weekOf } from "./quests";
import { detailPath, emptyCanvas, fetchDetail, fromPlanner, loadCanvas, nextLink, saveCanvas, CanvasError } from "./canvas";
import type { Course } from "./types";

describe("任務", () => {
  it("週の終わり（月曜始まり）", () => {
    expect(weekEnd("2026-11-29")).toBe("2026-11-29"); // 日曜
    expect(weekEnd("2026-11-30")).toBe("2026-12-06");
    expect(weekEnd("2026-11-30", 2)).toBe("2026-12-20");
  });
  it("試験は 14 日前、課題は締切の 7 日前から表示する", () => {
    const today = "2026-11-30"; // 月
    expect(inWindow({ kind: "exam", date: "2026-12-14" }, today)).toBe(true);
    expect(inWindow({ kind: "exam", date: "2026-12-15" }, today)).toBe(false);
    expect(inWindow({ kind: "commission", date: "2026-12-07" }, today)).toBe(true);
    expect(inWindow({ kind: "commission", date: "2026-12-08" }, today)).toBe(false);
    expect(inWindow({ kind: "commission", date: "2026-12-08", alertKind: "note" }, today)).toBe(true);
    expect(inWindow({ kind: "world", date: "2026-11-29" }, today)).toBe(false);
    expect(weekOf("2026-12-08", today)).toBe(1);
  });
  it("Canvas の種類分け", () => {
    expect(classifyCanvas("assignment", "第9回_自宅中間テスト")).toBe("exam");
    expect(classifyCanvas("quiz", "確認問題")).toBe("exam");
    expect(classifyCanvas("announcement", "次回はZoomで実施")).toBe("world");
    expect(classifyCanvas("announcement", "教室変更のお知らせ")).toBe("legend");
    expect(classifyCanvas("assignment", "第5回 演習レポート")).toBe("commission");
    expect(classifyCanvas("assignment", "期末レポートの締切")).toBe("commission");
    expect(classifyCanvas("assignment", "Final Report")).toBe("commission");
    expect(classifyCanvas("announcement", "中間テストのお知らせ")).toBe("legend");
  });
  it("電子物性工学の第 9 回は締切を出し、第 10 回の公開時刻は出さない", () => {
    const course = { course_id: 12, context_name: "電子物性工学" };
    const unlock = "2026-11-30T03:30:00Z";
    const next = {
      ...course,
      plannable_type: "assignment",
      plannable_id: 10,
      plannable_date: unlock,
      plannable: { title: "第10回_自宅中間テスト", due_at: null, unlock_at: unlock, todo_date: unlock, start_at: unlock },
    };
    expect(fromPlanner({ ...next, plannable_id: 9, plannable: { title: "第9回_自宅中間テスト", due_at: "2026-11-29T14:59:00Z" } })).toMatchObject({ kind: "exam", date: "2026-11-29", time: "23:59" });
    expect(fromPlanner(next)).toBeNull();
    expect(fromPlanner({ ...next, plannable_type: "quiz" })).toBeNull();
    expect(fromPlanner({ ...next, plannable_type: "calendar_event" })).toBeNull();
    expect(fromPlanner({ ...next, plannable_type: "calendar_event", plannable: { title: "第10回_自宅中間テスト 公開開始", start_at: unlock } })).toBeNull();
    expect(fromPlanner({ ...next, plannable: { ...next.plannable, due_at: "2026-12-06T14:59:00Z" } })).toMatchObject({ kind: "exam", date: "2026-12-06", time: "23:59" });
  });
  it("日付が確かな試験予定とお知らせは残す", () => {
    expect(fromPlanner({ plannable_type: "calendar_event", plannable: { title: "期末試験", start_at: "2026-12-02T01:00:00Z" } })).toMatchObject({ kind: "exam", date: "2026-12-02", time: "10:00" });
    expect(fromPlanner({ plannable_type: "announcement", plannable: { title: "中間テストについて", posted_at: "2026-11-30T00:00:00Z" } })).toMatchObject({ kind: "legend", date: "2026-11-30" });
  });
  it("古いキャッシュから公開日を取り除き、再同期できる", () => {
    const exam = fromPlanner({ plannable_type: "assignment", plannable_id: 10, plannable: { title: "第10回_自宅中間テスト", due_at: "2026-11-30T03:30:00Z" } })!;
    const notice = fromPlanner({ plannable_type: "announcement", plannable: { title: "中間テストについて", posted_at: "2026-11-30T00:00:00Z" } })!;
    const old = { ...emptyCanvas(), proxy: "https://proxy.example", token: "test_token", syncedAt: "2026-11-30T01:00:00Z", items: [exam, { ...notice, kind: "exam" }] };
    let raw = JSON.stringify(old);
    vi.stubGlobal("localStorage", { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } });
    try {
      expect(loadCanvas()).toMatchObject({ proxy: old.proxy, token: old.token, items: [notice], syncedAt: null });
      saveCanvas({ ...loadCanvas(), items: [exam], syncedAt: old.syncedAt });
      expect(loadCanvas()).toMatchObject({ items: [exam], syncedAt: old.syncedAt });
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("planner の 1 件を読む（日本時間に直す・提出済みは完了）", () => {
    const it = fromPlanner({
      plannable_type: "assignment",
      plannable_id: 7,
      context_name: "2026後期 電気回路Ⅱ",
      html_url: "/courses/1/assignments/7",
      plannable: { title: "レポート", due_at: "2026-12-01T14:59:00Z" },
      submissions: { submitted: true },
    })!;
    expect(it.date).toBe("2026-12-01");
    expect(it.time).toBe("23:59");
    expect(it.done).toBe(true);
    expect(it.url).toBe("https://nu.instructure.com/courses/1/assignments/7");
    expect(fromPlanner({ plannable_type: "planner_note", plannable: { title: "x", todo_date: "2026-12-01" } })).toBeNull();
  });
  it("Link ヘッダーの次ページ", () => {
    expect(nextLink('<https://p.dev/api/v1/planner/items?page=2>; rel="next", <https://p.dev/x>; rel="last"')).toBe("https://p.dev/api/v1/planner/items?page=2");
    expect(nextLink(null)).toBeNull();
  });
  it("コース名から時間割の科目を当てる（いちばん長い一致）", () => {
    const c = (id: string, name: string) => ({ id, name }) as Course;
    const cs = [c("a", "電気回路"), c("b", "電気回路Ⅱ"), c("c", "英語")];
    expect(matchCourse("2026後期 電気回路Ⅱ（月1）", cs)?.id).toBe("b");
    expect(matchCourse("哲学", cs)).toBeNull();
  });
});

describe("Canvas の中身", () => {
  it("planner から course_id と plannable_id を残す", () => {
    const it0 = fromPlanner({ plannable_type: "assignment", plannable_id: 77, course_id: 12, context_name: "x", plannable: { title: "課題1", due_at: "2026-12-04T14:59:00Z", points_possible: 10 } });
    expect(it0?.cid).toBe("12");
    expect(it0?.pid).toBe("77");
    expect(it0?.points).toBe(10);
  });
  it("種類ごとの API パス", () => {
    expect(detailPath({ type: "assignment", cid: "12", pid: "77" })).toBe("/api/v1/courses/12/assignments/77");
    expect(detailPath({ type: "quiz", cid: "12", pid: "5" })).toBe("/api/v1/courses/12/quizzes/5");
    expect(detailPath({ type: "announcement", cid: "12", pid: "9" })).toBe("/api/v1/courses/12/discussion_topics/9");
    expect(detailPath({ type: "calendar_event", cid: null, pid: "3" })).toBe("/api/v1/calendar_events/3");
    expect(detailPath({ type: "assignment", cid: "../x", pid: "1" })).toBeNull();
    expect(detailPath({ type: "wiki_page", cid: "1", pid: "1" })).toBeNull();
  });
});

describe("任務の中身の取得", () => {
  const it1 = { id: "assignment:1", kind: "commission" as const, type: "assignment", title: "x", course: "c", date: "2026-12-01", time: null, url: null, done: false, cid: "1", pid: "1" };
  const cfg = { proxy: "https://p.example", token: "tok" };
  it("古い中継サーバーの 404（上流の印なし）は proxy", async () => {
    const f = (async () => new Response("path not allowed", { status: 404 })) as unknown as typeof fetch;
    await expect(fetchDetail(cfg, it1, f)).rejects.toMatchObject({ code: "proxy" });
  });
  it("Canvas の 404（上流の印あり）は other", async () => {
    const f = (async () => new Response("{}", { status: 404, headers: { "X-Upstream-Status": "404" } })) as unknown as typeof fetch;
    const e = await fetchDetail(cfg, { ...it1, id: "assignment:2" }, f).catch((x) => x);
    expect(e).toBeInstanceOf(CanvasError);
    expect(e.code).toBe("other");
  });
});
