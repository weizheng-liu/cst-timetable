import { dayName, t, tv } from "../lib/i18n";
import { useEffect, useMemo, useState } from "preact/hooks";
import { DoorOpen, Info, RotateCcw } from "lucide-preact";
import { tokyoToday } from "../lib/alerts";
import type { PeriodTimes } from "../lib/periods";
import { defaultSlot, groupByBuilding, loadRooms, LONG_FREE, roomStatus, termNotice, type Building, type RoomsData, type RoomStatus } from "../lib/rooms";
import { Seg } from "./Seg";

interface Props {
  year: number;
  view: "前期" | "後期";
  times: PeriodTimes;
  homeCampus: string | null;
}

const buildingName = (b: Building) => t(b.label, b.n != null ? { n: b.n } : undefined);

/** 空き教室：キャンパス・曜日・時限を選ぶと、時間割に授業が入っていない教室を建物ごとに出す */
export function RoomsPanel({ year, view, times, homeCampus }: Props) {
  const [data, setData] = useState<RoomsData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    loadRooms(year).then(setData, () => setFailed(true));
  }, [year]);

  const maxPeriod = Math.max(6, data?.maxPeriod ?? 6);
  const initial = useMemo(() => defaultSlot(times, maxPeriod), [times, maxPeriod]);
  const [day, setDay] = useState(initial.day);
  const [period, setPeriod] = useState(initial.period);
  const [campus, setCampus] = useState<string | null>(null);
  const [longOnly, setLongOnly] = useState(false);

  const campuses = data ? Object.keys(data.campuses).sort((a, b) => (a === homeCampus ? -1 : b === homeCampus ? 1 : a.localeCompare(b, "ja"))) : [];
  const cur = campus && campuses.includes(campus) ? campus : campuses[0] ?? null;
  const all = useMemo(() => (data && cur ? roomStatus(data, cur, view, day, period, maxPeriod) : []), [data, cur, view, day, period, maxPeriod]);
  const free = all.filter((r) => r.free && (!longOnly || (r.until ?? 0) - period + 1 >= LONG_FREE));
  const groups = groupByBuilding(free);
  const totals = useMemo(() => new Map(groupByBuilding(all).map((g) => [g.building.key, g.rooms.length])), [all]);
  const atDefault = day === initial.day && period === initial.period;
  const notice = data ? termNotice(data, view, tokyoToday()) : null;
  const time = times[period];

  if (failed) return <div class="empty-state">{t("空き教室のデータを読み込めませんでした。通信を確認してください。")}</div>;
  if (!data || !cur) return <div class="empty-state">{t("読み込み中…")}</div>;

  return (
    <div class="er">
      <div class="er-controls">
        {campuses.length > 1 && <Seg label={t("キャンパス")} items={campuses.map((c) => ({ v: c, label: c }))} value={cur} onChange={setCampus} />}
        <Seg label={t("曜日")} items={[1, 2, 3, 4, 5, 6].map((d) => ({ v: d, label: dayName(d), mark: d === initial.day && initial.now ? ("now" as const) : undefined }))} value={day} onChange={setDay} />
        <Seg label={t("時限")} items={Array.from({ length: maxPeriod }, (_, i) => ({ v: i + 1, label: t("{p}限", { p: i + 1 }), mark: day === initial.day && i + 1 === initial.period && initial.now ? ("now" as const) : undefined }))} value={period} onChange={setPeriod} />
        <div class="er-when">
          <span class="eyebrow">{time ? `${time[0]}–${time[1]}` : ""} · {tv(view)}</span>
          {atDefault ? (
            <span class="er-now">{initial.now ? t("いまの時限") : t("次の時限")}</span>
          ) : (
            <button
              type="button"
              class="er-reset"
              onClick={() => {
                setDay(initial.day);
                setPeriod(initial.period);
              }}
            >
              <RotateCcw size={12} /> {initial.now ? t("いまに戻す") : t("次の時限に戻す")}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <p class="er-warn" role="note">
          <Info size={14} />
          <span>{notice === "after" ? t("{term}の授業期間が終わっています。試験期間・休みは教室の使い方が時間割と違うので、この一覧は当てになりません。", { term: tv(view) }) : t("{term}の授業はまだ始まっていません。この一覧は授業が始まってからの目安です。", { term: tv(view) })}</span>
        </p>
      )}

      <div class="er-sum">
        <span>
          <b class="num">{free.length}</b> <span class="muted">/ {t("{n}室", { n: all.length })}</span> {t("空き")}
        </span>
        <button type="button" class="chip" aria-pressed={longOnly} onClick={() => setLongOnly(!longOnly)}>
          {t("{n}コマ以上続けて空き", { n: LONG_FREE })}
        </button>
      </div>

      {groups.map((g) =>
        g.building.other ? (
          <details key={g.building.key} class="er-group er-other">
            <summary class="section-label">
              {buildingName(g.building)} · {t("空き {n}/{m}", { n: g.rooms.length, m: totals.get(g.building.key) ?? 0 })}
            </summary>
            <p class="small muted">{t("番号から建物が分からない部屋です。学科の製図室・ゼミ室などで、自由に使えないことがあります。")}</p>
            <Tiles rooms={g.rooms} period={period} />
          </details>
        ) : (
          <section key={g.building.key} class="er-group">
            <h3 class="section-label">
              {buildingName(g.building)} · {t("空き {n}/{m}", { n: g.rooms.length, m: totals.get(g.building.key) ?? 0 })}
            </h3>
            <Tiles rooms={g.rooms} period={period} />
          </section>
        ),
      )}
      {!groups.length && (
        <div class="empty-state">
          <DoorOpen size={22} />
          <div>{longOnly ? t("{n}コマ以上続けて空いている教室はありません。", { n: LONG_FREE }) : t("この時限に空いている教室はありません。")}</div>
        </div>
      )}

      <p class="er-foot small muted">
        {t("全学科・共通科目の時間割（{y}年度シラバス）で、このコマに授業が入っていない教室です。サークルの利用・補講・試験・大学院の授業・教室の予約は入っていません。実験室など実験・実習にしか使わない部屋は出していません。", { y: data.year })}
      </p>
    </div>
  );
}

function Tiles({ rooms, period }: { rooms: RoomStatus[]; period: number }) {
  return (
    <ul class="er-tiles">
      {rooms.map((r) => {
        const span = (r.until ?? period) - period + 1;
        const long = span >= LONG_FREE;
        const tip = r.day.map((name, i) => (name ? `${t("{p}限", { p: i + 1 })} ${name}` : null)).filter(Boolean).join("\n");
        return (
          <li key={r.room} class={`er-tile ${long ? "long" : ""}`} title={tip || undefined}>
            <span class="er-room">
              <b class="num">{r.room}</b>
              {r.floor != null && <small>{t("{n}階", { n: r.floor })}</small>}
            </span>
            <span class="er-strip" aria-hidden="true">
              {r.day.map((name, i) => (
                <i key={i} class={`${name ? "busy" : i + 1 >= period && i + 1 <= (r.until ?? 0) ? "run" : ""} ${i + 1 === period ? "here" : ""}`} />
              ))}
            </span>
            <span class="er-until">
              {r.next ? (
                <>
                  {span > 1 ? t("{p}限まで空き", { p: r.until! }) : t("この時限だけ")}
                  <small>
                    {t("{p}限〜", { p: r.next.period })} {r.next.name}
                  </small>
                </>
              ) : (
                t("この日はこのあと授業なし")
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
