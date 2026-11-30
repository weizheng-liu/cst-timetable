import { emphOf, type Focus, type Letter } from "../lib/strategy";
import { type PeriodTimes } from "../lib/periods";
import { dateLabel, dayName, t, tv } from "../lib/i18n";
import { cellKey } from "../lib/schedule";
import type { Course } from "../lib/types";
import { roomOf, type Category } from "../lib/data";
import { ALERT_LABEL, md, tokyoWeekday, type Alert } from "../lib/alerts";
import type { Quest } from "../lib/quests";
import { QuestMark, QUEST_LABEL } from "./Quests";
import { ELEMENT_OF, ElementIcon, reactionOf } from "./Genshin";

const EN_DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT"];

interface Props {
  days: number; // 5 or 6
  periods: number; // 6 or 7
  times: PeriodTimes;
  onPeriod: (period: number) => void;
  cells: Map<string, Course[]>; // selected courses by cell (current term)
  offered: Set<string>; // cells where at least one course is offered
  category: (c: Course) => Category;
  onCell: (day: number, period: number) => void;
  target?: { day: number; period: number } | null; // 選択シートを開いている空きコマ
  moved?: string | null; // 直前に移動した科目（toast が消えるまで強調）
  isRequired?: (c: Course) => boolean; // 必修は「必」の印を付ける
  focusOf?: (c: Course) => Focus; // 出席が効く科目・点数の決め手が 1 つの科目に印
  alertsOf?: (c: Course, day: number) => Alert[]; // 近い試験・次回オンラインなど
  targetOf?: (c: Course) => Letter | null; // 科目ごとの目標評価。マスの右上に印を出す
  questOf?: (c: Course) => Quest | null; // 任務（Canvas の課題など）の菱形をマスの左下に
  genshin?: boolean; // 原神テーマ：元素の記号と、重複の「元素反応」を出す
}

/**
 * 「緋と方眼」の時間割。方眼紙の上にマスを明示配置し、同じ科目が連続する時限は 1 枚の色块にまとめる。
 * 四隅には製図の対位十字。重複は「斜線 + 1.5px 枠 + 角の点」を必ずセットで出す。
 */
export function Grid({ days, periods, times, onPeriod, cells, offered, category, onCell, target, moved, isRequired, focusOf, alertsOf, targetOf, questOf, genshin }: Props) {
  const todayIdx = tokyoWeekday() - 1; // 日本時間。月=0、日曜は 6 なので列なし
  const items = [];
  if (todayIdx < days)
    items.push(<div key="today-col" class="today-col" aria-hidden="true" style={{ gridColumn: todayIdx + 2, gridRow: `1 / span ${periods + 1}` }} />);
  for (let d = 1; d <= days; d++)
    items.push(
      <div key={`h${d}`} class={`head ${todayIdx === d - 1 ? "today" : ""}`} style={{ gridColumn: d + 1, gridRow: 1 }} aria-label={todayIdx === d - 1 ? t("{day}曜（今日）", { day: dayName(d) }) : undefined}>
        <span class="dname">{dayName(d)}</span>
        {todayIdx === d - 1 && <small class="today-tag">{t("今日")}</small>}
        <small class="en">{EN_DAYS[d - 1]}</small>
      </div>,
    );
  for (let p = 1; p <= periods; p++) {
    items.push(
      <button
        key={`p${p}`}
        class="period"
        style={{ gridColumn: 1, gridRow: p + 1 }}
        aria-label={t("{p}限 {a}〜{b}（授業時間を編集）", { p, a: times[p]?.[0] ?? "", b: times[p]?.[1] ?? "" })}
        onClick={() => onPeriod(p)}
      >
        <b>{p}</b>
        <small>{times[p]?.[0]}</small>
        <small class="end">{times[p]?.[1]}</small>
      </button>,
    );
  }
  const single = (d: number, p: number) => {
    const cs = cells.get(cellKey(d, p)) ?? [];
    return cs.length === 1 ? cs[0] : null;
  };
  for (let d = 1; d <= days; d++) {
    for (let p = 1; p <= periods; p++) {
      const cs = cells.get(cellKey(d, p)) ?? [];
      const label = t("{day}曜 {p}限", { day: dayName(d), p });
      const pos = { gridColumn: d + 1, gridRow: p + 1 };
      if (!cs.length) {
        const isTarget = target?.day === d && target?.period === p;
        items.push(
          <button
            key={`${d}-${p}`}
            class={`cell empty ${offered.has(cellKey(d, p)) ? "has-offer" : ""} ${isTarget ? "is-target" : ""}`}
            style={pos}
            aria-label={`${label} ${t("空き")}${offered.has(cellKey(d, p)) ? t("（開講科目あり）") : ""}`}
            onClick={() => onCell(d, p)}
          >
            {isTarget && <span aria-hidden="true">＋</span>}
          </button>,
        );
        continue;
      }
      if (cs.length > 1) {
        items.push(
          <button key={`${d}-${p}`} class="cell clash" style={pos} aria-label={`${label} ${cs.map((x) => x.name).join(t("と"))}${t("が重複")}`} onClick={() => onCell(d, p)}>
            {cs.slice(0, 2).map((c) => (
              <span key={c.id} class={`half cat-${category(c)}`}>
                {genshin && <ElementIcon el={ELEMENT_OF[category(c)]} size={11} class="half-el" />}
                <b>{c.name}</b>
              </span>
            ))}
            {genshin && (
              <span class="reaction" aria-hidden="true">
                {t(reactionOf(category(cs[0]), category(cs[1])))}
              </span>
            )}
          </button>,
        );
        continue;
      }
      const c = cs[0];
      if (single(d, p - 1)?.id === c.id) continue; // 上のマスにまとめて描いた
      let span = 1;
      while (p + span <= periods && single(d, p + span)?.id === c.id) span++;
      const all = alertsOf?.(c, d) ?? [];
      const hasNote = all.some((a) => a.kind === "note");
      const note = all.find((a) => a.kind === "note"); // 自分のメモ（一番近いもの）
      const main = all.filter((a) => a.kind !== "note").slice(0, 2); // マスには大事な順に 2 つまで
      const al = note ? [...main, note] : main;
      const ex = al.find((a) => a.kind === "exam" || a.kind === "quiz");
      const tg = targetOf?.(c) ?? null;
      const must = !!isRequired?.(c);
      const q = questOf?.(c) ?? null;
      const room = roomOf(c);
      items.push(
        <button
          key={`${d}-${p}`}
          class={`cell filled cat-${category(c)} ${moved === c.id ? "is-moved" : ""} ${ex ? "has-exam" : ""} ${al.length ? "has-alert" : ""} ${hasNote ? "has-note" : ""} ${must ? "is-must" : ""} ${tg ? `has-tg tg-${tg}` : ""} ${q ? `has-quest q-${q.kind}` : ""}`}
          style={{ gridColumn: d + 1, gridRow: `${p + 1} / span ${span}` }}
          aria-label={`${label}${span > 1 ? `–${p + span - 1}` : ""} ${c.name}${room ? `, ${t("教室 {room}", { room })}` : ""}${must ? t("（必修）") : ""}${tg ? t("（目標 {g}）", { g: tg }) : ""}${all.map((a) => `, ${dateLabel(a.date)} ${tv(ALERT_LABEL[a.kind])}${a.text ? `：${a.text}` : ""}`).join("")}${q ? `, ${dateLabel(q.date)} ${t(QUEST_LABEL[q.kind])}${q.title ? `：${q.title}` : ""}` : ""}`}
          onClick={() => onCell(d, p)}
        >
          <b class="name">
            {tg && (
              <i class={`tg tg-${tg}`} aria-hidden="true">
                {tg}
              </i>
            )}
            {c.name}
          </b>
          {al.length > 0 && (
            <span class="alerts" aria-hidden="true">
              {al.map((a) => (
                <i key={a.kind} class={`al al-${a.kind}`}>
                  {a.kind === "note" ? a.text : <>
                    {a.kind === "exam" || a.kind === "quiz" || a.kind === "task" ? `${md(a.date)} ` : ""}
                    {tv(ALERT_LABEL[a.kind])}
                  </>}
                </i>
              ))}
            </span>
          )}
          <small class="meta">
            {room && <span class="cell-room num">{room}</span>}
            {must && <b class="must">{t("必")}</b>}
            {(() => {
              const f = focusOf?.(c);
              if (f?.kind === "pick") {
                const x = emphOf(f.emph);
                return x.short ? <b class={`fx-dot em em-${f.emph} tier${x.tier}`} title={t(x.label)}>{t(x.short)}</b> : null;
              }
              return f?.kind === "attend" ? <b class="fx-dot att" title={t("出席が効く")}>{t("出")}</b> : f?.kind === "score" ? <b class="fx-dot score">{f.decider.by === "test" ? t("試") : f.decider.by === "report" ? t("レ") : t("点")}</b> : null;
            })()}
            {!room && <span class="cell-teacher">{tv(c.teachers[0]) ?? ""}</span>}
            {genshin && <ElementIcon el={ELEMENT_OF[category(c)]} size={11} class="cell-el" />}
            {q && (
              <span class="cell-quest">
                <QuestMark kind={q.kind} size={11} lore={genshin} />
              </span>
            )}
          </small>
        </button>,
      );
    }
  }
  return (
    <div class="gridwrap">
      <div class="grid" style={{ "--days": days, "--periods": periods }} role="grid" aria-label={t("時間割")}>
        {items}
        <i class="reg tl" aria-hidden="true" />
        <i class="reg tr" aria-hidden="true" />
        <i class="reg bl" aria-hidden="true" />
        <i class="reg br" aria-hidden="true" />
      </div>
    </div>
  );
}

export function GridSkeleton({ days = 6, periods = 6 }) {
  const items = [];
  for (let d = 0; d < days; d++) items.push(<div key={`h${d}`} class="skeleton" style={{ gridColumn: d + 2, gridRow: 1, height: 12, margin: "auto 8px" }} />);
  for (let p = 0; p < periods; p++)
    for (let d = 0; d < days; d++) items.push(<div key={`${d}${p}`} class="skeleton" style={{ gridColumn: d + 2, gridRow: p + 2, opacity: 0.7 }} />);
  return (
    <div class="gridwrap">
      <div class="grid" style={{ "--days": days, "--periods": periods }} aria-busy="true" aria-label={t("読み込み中")}>
        {items}
      </div>
    </div>
  );
}

/** sine segment with `cycles` periods and amplitude `amp` across a 100x40 box */
export function tracePath(cycles: number, amp: number): string {
  if (cycles <= 0) return "M0 20 L100 20";
  const pts: string[] = [];
  const steps = Math.max(24, cycles * 16);
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * 100;
    const y = 20 - amp * Math.sin((i / steps) * cycles * 2 * Math.PI);
    pts.push(`${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return pts.join(" ");
}

/**
 * オシロスコープテーマ専用: 曜日ごとの「負荷波形」。振幅と周期数がその日のコマ数に比例し、
 * 重複がある日は赤いトレースになる。列は時間割のマスと揃えてある。
 */
export function ScopeTrace({ days, cells }: { days: number; cells: Map<string, Course[]> }) {
  const cols = [];
  cols.push(
    <div key="l" class="trace-label num">
      LOAD
    </div>,
  );
  for (let d = 1; d <= days; d++) {
    let n = 0;
    let err = false;
    for (let p = 1; p <= 7; p++) {
      const cs = cells.get(cellKey(d, p)) ?? [];
      if (cs.length) n++;
      if (cs.length > 1) err = true;
    }
    cols.push(
      <svg key={d} class={`trace ${err ? "err" : ""} ${n ? "" : "idle"}`} viewBox="0 0 100 40" preserveAspectRatio="none">
        <line x1="0" y1="20" x2="100" y2="20" class="axis" />
        <path d={tracePath(n, n ? 5 + n * 2.2 : 0)} />
      </svg>,
    );
  }
  return (
    <div class="scope-trace" style={{ "--days": days }} aria-hidden="true">
      {cols}
    </div>
  );
}
