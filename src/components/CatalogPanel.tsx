import { t, tv } from "../lib/i18n";
import { useMemo, useState } from "preact/hooks";
import { KINDS, buildCatalog, type Kind } from "../lib/catalog";
import { electronicsFieldOf } from "../lib/electronics-fields";
import type { PeriodTimes } from "../lib/periods";
import { isUnscheduled } from "../lib/schedule";
import type { Letter } from "../lib/strategy";
import { CatalogTimetable } from "./CatalogTimetable";
import { TargetPick } from "./Target";
import type { Course, ReqCourse, Requirements } from "../lib/types";

interface Props {
  courses: Course[]; // 今学期・表示中の学年で取れる科目
  department: string | undefined;
  req: Requirements | null;
  reqOf: (c: Course) => ReqCourse | undefined;
  selected: Course[];
  cells: Map<string, Course[]>;
  times: PeriodTimes;
  view: "前期" | "後期";
  isPassed: (c: Course) => boolean;
  onToggle: (c: Course) => void;
  onMove: (from: Course, to: Course) => void;
  onOpen: (c: Course) => void;
  homeCampus: string | null;
  targetOf: (c: Course) => Letter | null;
  onTarget: (c: Course, g: Letter | null) => void;
}

/** 今学期に取れる科目の一覧。区分ごとに色分けし、クラスごとの曜日・時限をボタンで出す */
export function CatalogPanel({ courses, department, req, reqOf, selected, cells, times, view, isPassed, onToggle, onMove, onOpen, homeCampus, targetOf, onTarget }: Props) {
  const cat = useMemo(() => buildCatalog(courses, reqOf, req, homeCampus), [courses, req, homeCampus]);
  const sections = useMemo(() => new Map([...cat.values()].flat().map((entry) => [entry.key, entry.sections])), [cat]);
  const scheduled = useMemo(() => selected.filter((c) => !isUnscheduled(c)), [selected]);
  const selectedIds = useMemo(() => new Set(selected.map((c) => c.id)), [selected]);
  const [only, setOnly] = useState<Kind | "all">("all");
  const [move, setMove] = useState<{ entry: string; id: string } | null>(null);
  const filter = (kind: Kind | "all") => { setMove(null); setOnly(kind); };
  const kinds = KINDS.filter((k) => cat.get(k.id)!.length);
  return (
    <>
      <div class="chips cat-chips" role="tablist" aria-label={t("区分で絞り込み")}>
        <button role="tab" aria-selected={only === "all"} class={`chip ${only === "all" ? "on" : ""}`} onClick={() => filter("all")}>
          {t("すべて")}
        </button>
        {kinds.map((k) => (
          <button key={k.id} role="tab" aria-selected={only === k.id} class={`chip kchip t-${k.tone} ${only === k.id ? "on" : ""}`} onClick={() => filter(k.id)}>
            <i class="kmark" aria-hidden="true">{tv(k.mark)}</i>
            {tv(k.label)}
            <span class="num">{cat.get(k.id)!.length}</span>
          </button>
        ))}
      </div>
      <p class="cat-guide">{t("マスをタップして選択。選択済みのつまみをドラッグするか、タップして移動先を選べます。")}</p>
      <div class="cat-legend">
        <span class="is-current">{t("この科目のクラス")}</span>
        <span class="is-other">{t("選択済みの別科目")}</span>
        <span class="is-conflict">{t("時間が重複")}</span>
        <span class="is-away">{t("別キャンパス")}</span>
      </div>
      {kinds
        .filter((k) => only === "all" || only === k.id)
        .map((k) => (
          <section key={k.id} class={`cat-sec t-${k.tone}`}>
            <h3 class="cat-h">
              <i class="kmark" aria-hidden="true">{tv(k.mark)}</i>
              {tv(k.label)}
              <span class="num">{t("{n}科目", { n: cat.get(k.id)!.length })}</span>
            </h3>
            <ul class="cat-list">
              {cat.get(k.id)!.map((e, i, list) => {
                const passed = isPassed(e.sections[0]);
                const chosen = e.sections.find((c) => selectedIds.has(c.id));
                const tg = targetOf(e.sections[0]);
                // 別キャンパスだけの科目は、最初の 1 件の前に見出しを入れて下にまとめる
                const awayHead = e.away && !list[i - 1]?.away;
                return [
                  awayHead && (
                    <li key={`${e.key}-away`} class="cat-away-h" aria-hidden="true">
                      {t("ここから {c}キャンパスのみで開講（在籍は {h}）", { c: e.sections[0].campus ?? "—", h: homeCampus ?? "—" })}
                    </li>
                  ),
                  <li key={e.key} class={`cat-item ${passed ? "passed" : ""} ${chosen ? "has-on" : ""} ${e.away ? "away-item" : ""}`}>
                    <div class="cat-top">
                      <button type="button" class="cat-name" onClick={() => onOpen(chosen ?? e.sections[0])}>
                        <b>{e.name}</b>
                        <span class="cat-details">{t("詳細")}</span>
                        <span class="cat-meta">
                          <em class="num">{e.credits}</em>{t("単位")}
                          {department === "09" && <span class="cat-field">{t(electronicsFieldOf(e.name))}</span>}
                          {e.tag && e.tag !== k.label && <> · {tv(e.tag)}</>}
                          {passed && <span class="tag pass">{t("修得済")}</span>}
                        </span>
                      </button>
                      <TargetPick size="sm" value={tg} onChange={(g) => onTarget(e.sections[0], g)} label={t("{name} の目標評価", { name: e.name })} />
                    </div>
                    <CatalogTimetable entry={e} sections={sections} selected={scheduled} selectedIds={selectedIds}
                      cells={cells} times={times} view={view} homeCampus={homeCampus} movingId={move?.entry === e.key ? move.id : null}
                      onMoving={setMove} onMove={onMove} onToggle={onToggle} onOpen={onOpen} />
                  </li>,
                ];
              })}
            </ul>
          </section>
        ))}
      {!kinds.length && <p class="muted">{t("この学期に取れる科目が見つかりません。")}</p>}
    </>
  );
}
