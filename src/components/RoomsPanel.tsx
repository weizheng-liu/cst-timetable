import { dayName, t, tv } from "../lib/i18n";
import { useEffect, useMemo, useState } from "preact/hooks";
import { DoorOpen, Info, RotateCcw } from "lucide-preact";
import { tokyoToday } from "../lib/alerts";
import type { PeriodTimes } from "../lib/periods";
import { contiguous, defaultSlot, groupByBuilding, loadRooms, nextRunStep, roomStatus, runLength, termNotice, type Building, type RoomsData, type RoomStatus } from "../lib/rooms";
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
  const [periods, setPeriods] = useState<number[]>([initial.period]);
  const [campus, setCampus] = useState<string | null>(null);
  const [step, setStep] = useState<number | null>(null); // 「{n}コマ以上続けて空き」。null は絞り込みなし

  const campuses = data ? Object.keys(data.campuses).sort((a, b) => (a === homeCampus ? -1 : b === homeCampus ? 1 : a.localeCompare(b, "ja"))) : [];
  const cur = campus && campuses.includes(campus) ? campus : campuses[0] ?? null;
  const together = contiguous(periods);
  // 選んだ時限の数以下の段階は必ず満たすので、絞り込みなしと同じに扱う
  const minRun = together && step != null && step > periods.length ? step : null;
  const nextStep = nextRunStep(minRun, periods.length, maxPeriod);
  const all = useMemo(() => (data && cur ? roomStatus(data, cur, view, day, periods, maxPeriod) : []), [data, cur, view, day, periods.join(), maxPeriod]);
  const free = all.filter((r) => r.free && (minRun == null || runLength(r) >= minRun));
  const groups = groupByBuilding(free);
  const totals = useMemo(() => new Map(groupByBuilding(all).map((g) => [g.building.key, g.rooms.length])), [all]);
  const atDefault = day === initial.day && periods.length === 1 && periods[0] === initial.period;
  const notice = data ? termNotice(data, view, tokyoToday()) : null;
  const first = Math.min(...periods);
  const last = Math.max(...periods);
  const time = together && times[first] && times[last] ? [times[first][0], times[last][1]] : null;
  const toggle = (p: number) => setPeriods((ps) => (ps.includes(p) ? (ps.length > 1 ? ps.filter((x) => x !== p) : ps) : [...ps, p].sort((a, b) => a - b)));

  if (failed) return <div class="empty-state">{t("空き教室のデータを読み込めませんでした。通信を確認してください。")}</div>;
  if (!data || !cur) return <div class="empty-state">{t("読み込み中…")}</div>;

  return (
    <div class="er">
      <div class="er-controls">
        {campuses.length > 1 && <Seg label={t("キャンパス")} items={campuses.map((c) => ({ v: c, label: c }))} value={cur} onChange={setCampus} />}
        <Seg label={t("曜日")} items={[1, 2, 3, 4, 5, 6].map((d) => ({ v: d, label: dayName(d), mark: d === initial.day && initial.now ? ("now" as const) : undefined }))} value={day} onChange={setDay} />
        <div class="er-periods" role="group" aria-label={t("時限（複数選べます）")}>
          {Array.from({ length: maxPeriod }, (_, i) => i + 1).map((p) => (
            <button key={p} type="button" aria-pressed={periods.includes(p)} class={day === initial.day && p === initial.period && initial.now ? "now" : ""} onClick={() => toggle(p)}>
              {t("{p}限", { p })}
            </button>
          ))}
        </div>
        <div class="er-when">
          <span class="eyebrow">{time ? `${time[0]}–${time[1]}` : ""} · {tv(view)}{periods.length > 1 ? ` · ${t("{n}コマすべて空き", { n: periods.length })}` : ""}</span>
          {atDefault ? (
            <span class="er-now">{initial.now ? t("いまの時限") : t("次の時限")}</span>
          ) : (
            <button
              type="button"
              class="er-reset"
              onClick={() => {
                setDay(initial.day);
                setPeriods([initial.period]);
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
        <button type="button" class="chip er-step" aria-pressed={minRun != null} disabled={!together || (minRun == null && nextStep == null)} onClick={() => setStep(nextStep)} title={t("押すたびに 2 → 3 → … → {m} コマ → 絞り込みなし", { m: maxPeriod })}>
          {minRun != null ? t("{n}コマ以上続けて空き", { n: minRun }) : t("続けて空き：指定なし")}
        </button>
      </div>
      {!together && <p class="er-hint small muted">{t("飛び飛びの時限を選んでいるので、「続けて空き」は使えません。")}</p>}

      {groups.map((g) =>
        g.building.other ? (
          <details key={g.building.key} class="er-group er-other">
            <summary class="section-label">
              {buildingName(g.building)} · {t("空き {n}/{m}", { n: g.rooms.length, m: totals.get(g.building.key) ?? 0 })}
            </summary>
            <p class="small muted">{t("番号から建物が分からない部屋です。学科の製図室・ゼミ室などで、自由に使えないことがあります。")}</p>
            <Tiles rooms={g.rooms} periods={periods} />
          </details>
        ) : (
          <section key={g.building.key} class="er-group">
            <h3 class="section-label">
              {buildingName(g.building)} · {t("空き {n}/{m}", { n: g.rooms.length, m: totals.get(g.building.key) ?? 0 })}
            </h3>
            <Tiles rooms={g.rooms} periods={periods} />
          </section>
        ),
      )}
      {!groups.length && (
        <div class="empty-state">
          <DoorOpen size={22} />
          <div>{minRun != null ? t("{n}コマ以上続けて空いている教室はありません。", { n: minRun }) : t("この時限に空いている教室はありません。")}</div>
        </div>
      )}

      <p class="er-foot small muted">
        {t("全学科・共通科目の時間割（{y}年度シラバス）で、このコマに授業が入っていない教室です。サークルの利用・補講・試験・大学院の授業・教室の予約は入っていません。実験室など実験・実習にしか使わない部屋は出していません。", { y: data.year })}
      </p>
    </div>
  );
}

function Tiles({ rooms, periods }: { rooms: RoomStatus[]; periods: number[] }) {
  return (
    <ul class="er-tiles">
      {rooms.map((r) => {
        const len = runLength(r);
        const long = len >= 3;
        const tip = r.day.map((name, i) => (name ? `${t("{p}限", { p: i + 1 })} ${name}` : null)).filter(Boolean).join("\n");
        return (
          <li key={r.room} class={`er-tile ${long ? "long" : ""}`} title={tip || undefined}>
            <span class="er-room">
              <b class="num">{r.room}</b>
              {r.floor != null && <small>{t("{n}階", { n: r.floor })}</small>}
            </span>
            <span class="er-strip" aria-hidden="true">
              {r.day.map((name, i) => (
                <i key={i} class={`${name ? "busy" : r.run && i + 1 >= r.run.from && i + 1 <= r.run.to ? "run" : ""} ${periods.includes(i + 1) ? "here" : ""}`} />
              ))}
            </span>
            <span class="er-until">
              {r.run ? (r.run.from === r.run.to ? t("この時限だけ空き") : t("{a}〜{b}限 続けて空き（{n}コマ）", { a: r.run.from, b: r.run.to, n: len })) : t("選んだ時限は空き")}
              <small>{r.next ? `${t("{p}限〜", { p: r.next.period })} ${r.next.name}` : t("このあと授業なし")}</small>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
