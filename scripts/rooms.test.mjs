import { describe, expect, it } from "vitest";
import { buildRooms } from "./build_rooms.mjs";

const course = (o) => ({ id: String(Math.random()), name: "X", term: "後期", campus: "船橋", room: "1021", lectureType: "講義", slots: [{ day: 1, period: 2 }], sessions: [], ...o });

describe("空き教室のデータ作り", () => {
  const out = buildRooms([
    course({ name: "電子回路", room: "1021", slots: [{ day: 1, period: 2 }] }),
    course({ name: "英語", room: "1021", term: "前期", slots: [{ day: 1, period: 3 }] }),
    course({ name: "実験", room: "9655", lectureType: "実験・実習" }),
    course({ name: "未定", room: "0000" }),
    course({ name: "仮", room: "9999" }),
    course({ name: "オンデマンド", room: "0000", slots: [{ day: 6, period: 6 }] }),
    course({ name: "土曜講義", room: "1022", slots: [{ day: 6, period: 6 }] }),
    course({ name: "線形代数", campus: "駿河台", room: "S505", term: "年間", slots: [{ day: 3, period: 1 }] }),
  ]);
  it("講義に使う部屋だけを入れ、仮の番号・実験にしか使わない部屋・土6の仮の枠（0000）は除く", () => {
    expect(Object.keys(out.campuses["船橋"])).toEqual(["1021", "1022"]); // 土6でも実際の教室番号があれば数える
    expect(out.campuses["駿河台"]["S505"]).toEqual([["年", 3, 1, "線形代数"]]);
    expect(out.campuses["船橋"]["1021"]).toEqual([["後", 1, 2, "電子回路"], ["前", 1, 3, "英語"]]);
  });
});
