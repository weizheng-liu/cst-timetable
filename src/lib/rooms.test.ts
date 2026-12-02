import { describe, expect, it } from "vitest";
import { PERIOD_TIMES } from "./periods";
import { defaultSlot, groupByBuilding, placeOf, roomStatus, termNotice, type RoomsData } from "./rooms";

describe("空き教室", () => {
  const data: RoomsData = {
    year: 2026,
    maxPeriod: 6,
    terms: { 前期: { start: "2026-04-13", end: "2026-07-17" }, 後期: { start: "2026-09-25", end: "2026-12-25" } },
    campuses: {
      船橋: {
        "1021": [["後", 1, 2, "電子回路"], ["後", 1, 5, "物理"]],
        "1432": [["前", 1, 3, "英語"]],
        "9655": [["年", 2, 1, "ゼミ"]],
      },
    },
  };
  it("教室番号から号館と階を読む", () => {
    expect(placeOf("船橋", "1021")).toMatchObject({ building: { label: "{n}号館", n: 10 }, floor: 2 });
    expect(placeOf("船橋", "0633")).toMatchObject({ building: { n: 6 }, floor: 3 });
    expect(placeOf("駿河台", "0144")).toMatchObject({ building: { n: 1 }, floor: 4 });
    expect(placeOf("駿河台", "S505")).toMatchObject({ building: { key: "S" }, floor: 5 });
    expect(placeOf("船橋", "9655").building.other).toBe(true);
  });
  it("学期と曜日で絞り、続けて空いている時限と次の授業を出す", () => {
    const r = roomStatus(data, "船橋", "後期", 1, 3);
    const room = (n: string) => r.find((x) => x.room === n)!;
    expect(room("1021")).toMatchObject({ free: true, until: 4, next: { period: 5, name: "物理" } });
    expect(room("1432")).toMatchObject({ free: true, until: 6, next: null }); // 前期の授業は後期には数えない
    expect(roomStatus(data, "船橋", "後期", 1, 2).find((x) => x.room === "1021")!.free).toBe(false);
  });
  it("号館の番号順、番号から分からない部屋は最後", () => {
    const g = groupByBuilding(roomStatus(data, "船橋", "後期", 2, 1));
    expect(g.map((x) => x.building.n ?? x.building.key)).toEqual([10, 14, "z"]);
  });
  it("開いたときは日本時間のいまの時限、休み時間なら次、授業後は翌日の 1 限", () => {
    const at = (iso: string) => defaultSlot(PERIOD_TIMES, 6, new Date(iso));
    expect(at("2026-12-02T04:30:00Z")).toEqual({ day: 3, period: 3, now: true }); // 水 13:30
    expect(at("2026-12-02T03:40:00Z")).toEqual({ day: 3, period: 3, now: false }); // 水 12:40 昼休み
    expect(at("2026-12-02T12:00:00Z")).toEqual({ day: 4, period: 1, now: false }); // 水 21:00
    expect(at("2026-12-06T01:00:00Z")).toEqual({ day: 1, period: 1, now: false }); // 日曜
  });
  it("授業期間の外なら知らせる", () => {
    expect(termNotice(data, "後期", "2026-12-02")).toBeNull();
    expect(termNotice(data, "後期", "2027-01-20")).toBe("after");
    expect(termNotice(data, "後期", "2026-09-01")).toBe("before");
  });
});
