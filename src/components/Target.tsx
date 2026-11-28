import { t } from "../lib/i18n";
import { effortFor, focusOf, MIN, strategyOf, type Letter } from "../lib/strategy";
import type { Course } from "../lib/types";
import { FocusBadge } from "./Strategy";

export const TARGET_LETTERS: Letter[] = ["S", "A", "B", "C"];

/** 目標評価の選択（S A B C）。選んでいる評価をもう一度押すと外れる */
export function TargetPick({ value, onChange, label, size }: { value: Letter | null; onChange: (g: Letter | null) => void; label: string; size?: "sm" }) {
  return (
    <div class={`tpick ${size === "sm" ? "sm" : ""}`} role="radiogroup" aria-label={label}>
      {TARGET_LETTERS.map((g) => (
        <button key={g} type="button" role="radio" aria-checked={value === g} class={`tp tp-${g} ${value === g ? "on" : ""}`} onClick={() => onChange(value === g ? null : g)}>
          {g}
        </button>
      ))}
    </div>
  );
}

/** その目標に届くために要ること（シラバスの配点から。自動計算の参考値） */
export function needLine(c: Course, g: Letter): string {
  const st = strategyOf(c);
  if (!st.complete) return t("{n} 点以上（配点は原文を確認）", { n: MIN[g] });
  if (st.examPct <= 0) return t("全項目で平均 {n} 点以上", { n: MIN[g] });
  const need = Math.round(effortFor(st, g) * 10) / 10;
  return need <= 0 ? t("試験・小テスト以外が満点なら届く") : t("試験・小テスト以外が満点のとき、試験・小テストで平均 {n}% 以上", { n: need });
}

interface Props {
  courses: Course[]; // 今学期（表示中の学年・学期）に選んでいる科目
  isRequired: (c: Course) => boolean;
  targetOf: (c: Course) => Letter | null;
  onTarget: (c: Course, g: Letter | null) => void;
  gpa: { gpa: number | null; credits: number; set: number; total: number };
  cumulative: number | null;
  past: { gpa: number | null; credits: number };
  termLabel: string;
  onOpen: (c: Course) => void;
}

/** 科目ごとの目標評価と、そこから出る予測 GPA */
export function TargetsPanel({ courses, isRequired, targetOf, onTarget, gpa, cumulative, past, termLabel, onOpen }: Props) {
  const rows = courses.filter((c) => c.credits > 0).sort((a, b) => +isRequired(b) - +isRequired(a) || b.credits - a.credits);
  if (!rows.length) return <div class="empty-state">{t("この学期に選んだ科目がありません。先に時間割に科目を追加してください。")}</div>;
  return (
    <>
      <div class="goal-head">
        <span class="small muted">{t("{term}の予測 GPA", { term: termLabel })}</span>
        <b class="big num gpa-num">{gpa.gpa != null ? gpa.gpa.toFixed(2) : "—"}</b>
        <span class="small">
          {gpa.gpa != null ? t("目標を決めた {n}/{m}科目 · {c}単位で計算", { n: gpa.set, m: gpa.total, c: gpa.credits }) : t("科目ごとに目標を選ぶと、ここに予測 GPA が出ます")}
        </span>
        {cumulative != null && <span class="small muted">{t("これまでの GPA {a}（{c}単位）と合わせると通算 {b}", { a: past.gpa!.toFixed(2), c: past.credits, b: cumulative.toFixed(2) })}</span>}
      </div>
      <ul class="goal-list">
        {rows.map((c) => {
          const g = targetOf(c);
          const must = isRequired(c);
          return (
            <li key={c.id} class={`goal-row ${must ? "is-must" : ""}`}>
              <button class="goal-name" onClick={() => onOpen(c)}>
                <b>{c.name}</b>
                <span class="small muted">
                  {t("{n}単位", { n: c.credits })}
                  {must ? ` · ${t("必修")}` : ""}
                </span>
              </button>
              <div class="goal-meta">
                <FocusBadge f={focusOf(c, must)} small />
              </div>
              <TargetPick value={g} onChange={(x) => onTarget(c, x)} label={t("{name} の目標評価", { name: c.name })} />
              <span class="goal-need small">{g ? needLine(c, g) : t("目標を選ぶと、必要な点を出します")}</span>
            </li>
          );
        })}
      </ul>
      <p class="fine">{t("GPA は「評価の点（S4・A3・B2・C1）× 単位」の合計 ÷ 総単位で計算します（日本大学の方式）。目標を決めた科目だけで計算し、単位の大きい科目ほど効きます。必要な点はシラバスの配点からの自動計算なので参考値です。")}</p>
    </>
  );
}

