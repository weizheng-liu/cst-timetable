import { describe, expect, it } from "vitest";
import { classifyCanvas, inWindow, matchCourse, weekEnd, weekOf } from "./quests";
import { fromPlanner, nextLink } from "./canvas";
import type { Course } from "./types";

describe("任務", () => {
  it("週の終わり（月曜始まり）", () => {
    expect(weekEnd("2026-11-29")).toBe("2026-11-29"); // 日曜
    expect(weekEnd("2026-11-30")).toBe("2026-12-06");
    expect(weekEnd("2026-11-30", 2)).toBe("2026-12-20");
  });
  it("試験は再来週まで、ほかは来週まで", () => {
    const today = "2026-11-30"; // 月
    expect(inWindow({ kind: "exam", date: "2026-12-20" }, today)).toBe(true);
    expect(inWindow({ kind: "commission", date: "2026-12-20" }, today)).toBe(false);
    expect(inWindow({ kind: "commission", date: "2026-12-13" }, today)).toBe(true);
    expect(inWindow({ kind: "world", date: "2026-11-29" }, today)).toBe(false);
    expect(weekOf("2026-12-08", today)).toBe(1);
  });
  it("Canvas の種類分け", () => {
    expect(classifyCanvas("assignment", "第9回_自宅中間テスト")).toBe("exam");
    expect(classifyCanvas("quiz", "確認問題")).toBe("exam");
    expect(classifyCanvas("announcement", "次回はZoomで実施")).toBe("world");
    expect(classifyCanvas("announcement", "教室変更のお知らせ")).toBe("legend");
    expect(classifyCanvas("assignment", "第5回 演習レポート")).toBe("commission");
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
