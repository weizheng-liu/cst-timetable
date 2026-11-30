import { dayName, t, tv } from "../lib/i18n";
import { useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { KINDS, buildCatalog, type Kind } from "../lib/catalog";
import { electronicsFieldOf } from "../lib/electronics-fields";
import { normName } from "../lib/credits";
import { roomOf } from "../lib/data";
import { slotLabel, type PeriodTimes } from "../lib/periods";
import { clashesWith, inTerm, isUnscheduled, termsOverlap } from "../lib/schedule";
import type { Letter } from "../lib/strategy";
import { CatalogTimetable } from "./CatalogTimetable";
import { TargetPick } from "./Target";
import type { Course, ReqCourse, Requirements } from "../lib/types";

interface Props {
  courses: Course[];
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

export function CatalogPanel({ courses, department, req, reqOf, selected, cells, times, view, isPassed, onToggle, onMove, onOpen, homeCampus, targetOf, onTarget }: Props) {
  const cat = useMemo(() => buildCatalog(courses, reqOf, req, homeCampus), [courses, req, homeCampus]);
  const sections = useMemo(() => new Map([...cat.values()].flat().map((entry) => [entry.key, entry.sections])), [cat]);
  const entries = useMemo(() => new Map([...cat.values()].flat().map((entry) => [entry.key, entry])), [cat]);
  const scheduled = useMemo(() => selected.filter((c) => !isUnscheduled(c)), [selected]);
  const selectedIds = useMemo(() => new Set(selected.map((c) => c.id)), [selected]);
  const selectedCredits = selected.filter((c) => inTerm(c, view)).reduce((sum, c) => sum + (c.credits || 0), 0);
  const [only, setOnly] = useState<Kind | "all">("all");
  const [active, setActive] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ day: number; period: number } | null>(null);
  const [choices, setChoices] = useState<Course[]>([]);
  const [freeOnly, setFreeOnly] = useState(false);
  const [lastPick, setLastPick] = useState<{ course: Course; previous?: Course } | null>(null);
  const results = useRef<HTMLDivElement>(null);
  const focusFromGrid = useRef(false);
  const current = active ? entries.get(active) ?? null : null;
  const selectedPreview = selected.find((c) => c.id === movingId) ?? selected.find((c) => normName(c.name) === active && inTerm(c, view));
  const previewCourse = selectedPreview ?? current?.sections[0];
  const kinds = KINDS.filter((k) => cat.get(k.id)!.length);
  const slotTitle = slot ? t("{day}曜 {p}限", { day: dayName(slot.day), p: slot.period }) : "";

  useLayoutEffect(() => {
    if (results.current) results.current.scrollTop = 0;
  }, [slot?.day, slot?.period, only, freeOnly]);

  useLayoutEffect(() => {
    if (!focusFromGrid.current || !results.current) return;
    focusFromGrid.current = false;
    const item = results.current.querySelector<HTMLElement>(".planner-active");
    if (item) results.current.scrollTop += item.getBoundingClientRect().top - results.current.getBoundingClientRect().top;
  });

  function editFromGrid(course: Course) {
    focusFromGrid.current = true;
    setSlot(null);
    setOnly("all");
    setFreeOnly(false);
    setActive(normName(course.name));
    setChoices([]);
  }

  function preview(key: string) {
    setActive(key);
    setMovingId(null);
    setChoices([]);
  }

  function blocked(course: Course) {
    return !isUnscheduled(course) && clashesWith(course, scheduled.filter((c) => normName(c.name) !== normName(course.name))).length > 0;
  }

  function pick(course: Course) {
    if (!selectedIds.has(course.id) && blocked(course)) return;
    setLastPick({ course, previous: selectedIds.has(course.id) ? course : selected.find((c) => normName(c.name) === normName(course.name) && termsOverlap(c.term, course.term)) });
    onToggle(course);
    if (selectedIds.has(course.id) && movingId === course.id) setMovingId(null);
    setChoices([]);
  }

  function move(from: Course, to: Course) {
    onMove(from, to);
    setChoices([]);
    setLastPick(null);
  }

  const matches = (course: Course) => (!slot || course.slots.some((s) => s.day === slot.day && s.period === slot.period)) && (!freeOnly || !blocked(course));

  function sectionButton(course: Course) {
    const on = selectedIds.has(course.id);
    const conflict = blocked(course);
    return <div key={course.id} class={["planner-section", on && "is-selected", conflict && "is-conflict"].filter(Boolean).join(" ")}>
      <span><b>{course.slots.length && !isUnscheduled(course) ? slotLabel(course.slots) : t("集中・時間外")}</b>
        <small>{[course.campus, course.teachers.join("・"), roomOf(course)].filter(Boolean).join(" · ")}</small></span>
      <button type="button" class="planner-pick" aria-pressed={on} disabled={!on && conflict} onClick={() => pick(course)}>
        {t(on ? "外す" : conflict ? "時間が重複" : "時間割に追加")}
      </button>
    </div>;
  }

  return (
    <div class="course-planner" data-sheet-drag-ignore>
      <div class="planner-pinned" data-sheet-drag-ignore>
        <div class="planner-status">
          <b>{previewCourse?.name ?? t("科目を選ぶか、空きマスをタップ")}</b>
          {selectedPreview && <button type="button" aria-label={`${t("外す")} ${selectedPreview.name}`} onClick={() => pick(selectedPreview)}>{t("外す")}</button>}
          {previewCourse && <button type="button" onClick={() => onOpen(previewCourse)}>{t("詳細")}</button>}
          {lastPick && <button type="button" onClick={() => { onToggle(lastPick.previous ?? lastPick.course); setLastPick(null); }}>{t("元に戻す")}</button>}
          {(active || slot) && <button type="button" onClick={() => { setActive(null); setMovingId(null); setSlot(null); setChoices([]); }}>{t("クリア")}</button>}
        </div>
        <div class="planner-board">
          <CatalogTimetable entry={current} sections={sections} selected={scheduled} selectedIds={selectedIds}
            cells={cells} times={times} view={view} slot={slot} movingId={movingId} onMoving={(id) => {
              setMovingId(id); setChoices([]);
              const course = selected.find((c) => c.id === id);
              if (course) editFromGrid(course);
            }}
            onMove={move} onToggle={pick} onPreview={editFromGrid}
            onChoose={setChoices} onSlot={(day, period) => { setSlot({ day, period }); setOnly("all"); setActive(null); setMovingId(null); setChoices([]); }} />
        </div>
        {choices.length > 0 && <div class="planner-choices" aria-label={t("クラスを選択")}>{choices.map(sectionButton)}</div>}
        <div class="planner-legend"><span class="free">{t("選べる時間")}</span><span class="conflict">{t("時間が重複")}</span><span>{t("選択済みの別科目")}</span></div>
        <div class="planner-filters">
          <label><input type="checkbox" checked={freeOnly} onChange={(e) => setFreeOnly(e.currentTarget.checked)} />{t("重複しないクラスのみ")}</label>
          <span class="planner-credits" role="status">{t("選択済み {n}単位", { n: selectedCredits })}</span>
          {slot && <button type="button" class="planner-slot-filter" aria-label={`${slotTitle} · ${t("クリア")}`} onClick={() => setSlot(null)}><b>{slotTitle}</b><span aria-hidden="true">×</span></button>}
        </div>
      </div>
      <div ref={results} class="planner-results">
        <div class="chips cat-chips" role="tablist" aria-label={t("区分で絞り込み")}>
          <button role="tab" aria-selected={only === "all"} class={"chip " + (only === "all" ? "on" : "")} onClick={() => setOnly("all")}>{t("すべて")}</button>
          {kinds.map((k) => <button key={k.id} role="tab" aria-selected={only === k.id} class={"chip kchip t-" + k.tone + (only === k.id ? " on" : "")} onClick={() => setOnly(k.id)}>
            <i class="kmark" aria-hidden="true">{tv(k.mark)}</i>{tv(k.label)}
          </button>)}
        </div>
        {kinds.filter((k) => only === "all" || only === k.id).map((k) => {
          const list = cat.get(k.id)!.filter((entry) => entry.sections.some(matches));
          if (!list.length) return null;
          return <section key={k.id} class={"cat-sec t-" + k.tone}>
            <h3 class="cat-h"><i class="kmark" aria-hidden="true">{tv(k.mark)}</i>{tv(k.label)}<span class="num">{t("{n}科目", { n: list.length })}</span></h3>
            <ul class="cat-list">{list.map((entry) => {
              const chosen = entry.sections.find((c) => selectedIds.has(c.id));
              return <li key={entry.key} class={["cat-item", chosen && "has-on", active === entry.key && "planner-active", isPassed(entry.sections[0]) && "passed"].filter(Boolean).join(" ")}>
                <div class="cat-top">
                  <button type="button" class="cat-name" aria-pressed={active === entry.key} onClick={() => preview(entry.key)}>
                    <b>{entry.name}</b>
                    <span class="cat-meta"><em class="num">{entry.credits}</em>{t("単位")}
                      {department === "09" && <span class="cat-field">{t(electronicsFieldOf(entry.name))}</span>}
                      {entry.tag && entry.tag !== k.label && <> · {tv(entry.tag)}</>}
                      {chosen && <span>{t("選択中")}</span>}
                      {isPassed(entry.sections[0]) && <span>{t("修得済")}</span>}
                    </span>
                  </button>
                  {chosen && <button type="button" class="planner-pick" aria-label={`${t("外す")} ${entry.name}`} onClick={() => pick(chosen)}>{t("外す")}</button>}
                  <button type="button" class="cat-details" onClick={() => onOpen(chosen ?? entry.sections[0])}>{t("詳細")}</button>
                  <TargetPick size="sm" value={targetOf(entry.sections[0])} onChange={(g) => onTarget(entry.sections[0], g)} label={t("{name} の目標評価", { name: entry.name })} />
                </div>
                {active === entry.key && entry.sections.some((c) => isUnscheduled(c) && matches(c)) &&
                  <div class="planner-sections">{entry.sections.filter((c) => isUnscheduled(c) && matches(c)).map(sectionButton)}</div>}
              </li>;
            })}</ul>
          </section>;
        })}
        {![...entries.values()].some((entry) => entry.sections.some(matches) && (only === "all" || only === entry.kind)) && <p class="muted">{t("この条件の科目はありません。")}</p>}
      </div>
    </div>
  );
}
