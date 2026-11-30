import { AlertTriangle, ArrowRight, Check, GripHorizontal, Link2 } from "lucide-preact";
import type { JSX } from "preact";
import { createPortal, memo } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Entry } from "../lib/catalog";
import { normName } from "../lib/credits";
import { dayName, t } from "../lib/i18n";
import { DAYS, slotLabel, type PeriodTimes } from "../lib/periods";
import { buildCells, cellKey, clashesWith, isUnscheduled } from "../lib/schedule";
import type { Course } from "../lib/types";

interface Props {
  entry: Entry;
  sections: Map<string, Course[]>;
  selected: Course[];
  selectedIds: Set<string>;
  cells: Map<string, Course[]>;
  times: PeriodTimes;
  view: "前期" | "後期";
  homeCampus: string | null;
  movingId: string | null;
  onMoving: (move: { entry: string; id: string } | null) => void;
  onMove: (from: Course, to: Course) => void;
  onToggle: (course: Course) => void;
  onOpen: (course: Course) => void;
}

interface Drag {
  pointer: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  wasMoving: boolean;
  moved: boolean;
  scroll: HTMLElement | null;
  frame: number;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
}

export const CatalogTimetable = memo(function CatalogTimetable({
  entry, sections, selected, selectedIds, cells, times, view, homeCampus, movingId, onMoving, onMove, onToggle, onOpen,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const [ghost, setGhost] = useState<{ name: string; width: number; height: number; x: number; y: number } | null>(null);
  const moving = selected.find((c) => c.id === movingId) ?? null;
  const alternatives = moving
    ? (sections.get(normName(moving.name)) ?? []).filter((c) => c.id !== moving.id && c.slots.length > 0 && !isUnscheduled(c) && !selectedIds.has(c.id))
    : [];
  const targets = new Map(alternatives.map((c) => [c.id, c]));
  const options = buildCells(entry.sections, view);
  const moves = buildCells(alternatives, view);
  const unplaced = entry.sections.filter((c) => !c.slots.length || isUnscheduled(c));
  const optionIds = new Set(entry.sections.map((c) => c.id));

  const periods = new Set<number>();
  let saturday = false;
  for (const key of [...options.keys(), ...cells.keys(), ...moves.keys()]) {
    const [day, period] = key.split("-").map(Number);
    periods.add(period);
    if (day === 6) saturday = true;
  }
  const weekdays = DAYS.slice(0, saturday ? 6 : 5);

  useEffect(() => () => {
    if (drag.current) cancelAnimationFrame(drag.current.frame);
  }, []);

  function setMoving(course: Course | null) {
    onMoving(course ? { entry: entry.key, id: course.id } : null);
  }

  function targetAt(x: number, y: number) {
    const tile = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-catalog-drop]");
    return tile && root.current?.contains(tile) ? tile.dataset.catalogDrop ?? null : null;
  }

  function trackDrag() {
    const active = drag.current;
    if (!active) return;
    if (active.scroll) {
      const rect = active.scroll.getBoundingClientRect();
      if (active.y < rect.top + 38) active.scroll.scrollTop -= 9;
      if (active.y > rect.bottom - 38) active.scroll.scrollTop += 9;
    }
    setHovered(targetAt(active.x, active.y));
    if (ghostRef.current) ghostRef.current.style.transform = `translate3d(${active.x - active.offsetX}px, ${active.y - active.offsetY}px, 0)`;
    active.frame = requestAnimationFrame(trackDrag);
  }

  function startDrag(event: JSX.TargetedPointerEvent<HTMLButtonElement>, course: Course) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const rect = handle.closest(".catalog-slot")!.getBoundingClientRect();
    drag.current = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
      wasMoving: movingId === course.id, moved: false, scroll: handle.closest<HTMLElement>(".sheet-body"), frame: 0,
      width: rect.width, height: rect.height, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top,
    };
    setMoving(course);
  }

  function moveDrag(event: JSX.TargetedPointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    active.x = event.clientX;
    active.y = event.clientY;
    if (!active.moved && Math.hypot(active.x - active.startX, active.y - active.startY) >= 6) {
      active.moved = true;
      setGhost({ name: moving?.name ?? "", width: active.width, height: active.height, x: active.x - active.offsetX, y: active.y - active.offsetY });
      trackDrag();
    }
  }

  function clearDrag() {
    if (drag.current) cancelAnimationFrame(drag.current.frame);
    drag.current = null;
    setHovered(null);
    setGhost(null);
  }

  function chooseTarget(from: Course, to: Course) {
    if (clashesWith(to, selected.filter((c) => c.id !== from.id)).length) return;
    onMove(from, to);
    setMoving(null);
  }

  function endDrag(event: JSX.TargetedPointerEvent<HTMLButtonElement>, course: Course) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const id = targetAt(event.clientX, event.clientY);
    const target = id ? targets.get(id) : undefined;
    clearDrag();
    if (active.moved && target && movingId === course.id) chooseTarget(course, target);
    if (!active.moved && active.wasMoving) setMoving(null);
  }

  function cancelDrag(event: JSX.TargetedPointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    clearDrag();
    setMoving(null);
  }

  function card(course: Course, scheduled: boolean, day = 0, period = 0, span = 1) {
    const on = selectedIds.has(course.id);
    const own = optionIds.has(course.id);
    const target = targets.has(course.id);
    const current = own || target;
    const campus = course.campus ?? (course.classFormat === "オンライン" ? t("オンライン") : "—");
    const away = !!(homeCampus && course.campus && course.campus !== homeCampus);
    const key = normName(course.name);
    const teachers = course.teachers.join("・") || "—";
    const occupied = selected.filter((c) => c.id !== course.id && (!target || c.id !== moving?.id) && (on || normName(c.name) !== key));
    const overlaps = scheduled ? (cells.get(cellKey(day, period)) ?? []).filter((c) => occupied.some((o) => o.id === c.id)) : [];
    const blocked = target && clashesWith(course, selected.filter((c) => c.id !== moving?.id)).length > 0;
    const collision = overlaps.length ? t("重複する科目 {names}", { names: overlaps.map((c) => c.name).join("・") }) : "";
    const movable = scheduled && on && sections.get(key)?.some((c) => c.id !== course.id && c.slots.length && !isUnscheduled(c));
    const action = target ? t("ここに移動") : !own ? t("科目の詳細") : on ? t("外す") : t("時間割に追加");
    const when = scheduled ? slotLabel(course.slots) : t("集中・時間外");
    const Status = collision ? AlertTriangle : target ? ArrowRight : own && on ? Check : own && scheduled && course.slots.length > 1 ? Link2 : null;
    const classes = ["catalog-slot", current ? "is-current" : "is-other", on && "is-selected", collision && "is-conflict", current && away && "is-away",
      target && (collision ? "is-target-conflict" : "is-target"), span > 1 && "is-linked",
      course.slots.some((s) => s.day === day && s.period === period - 1) && "is-linked-after",
      course.slots.some((s) => s.day === day && s.period === period + 1) && span === 1 && "is-linked-before",
      blocked && "is-blocked", hovered === course.id && "is-hovered", movingId === course.id && "is-moving"];
    return (
      <div key={course.id} class={classes.filter(Boolean).join(" ")} data-catalog-drop={target ? course.id : undefined} data-course={course.id} data-day={day} data-period={period} data-span={span} aria-disabled={blocked || undefined}>
        <button type="button" class="catalog-slot-pick" disabled={!!moving && !target}
          aria-pressed={own && !target ? on : undefined}
          aria-label={[course.name, when, campus, teachers, collision, action].filter(Boolean).join(" · ")}
          title={[current ? "" : course.name, when, campus, teachers, collision].filter(Boolean).join(" · ")}
          onClick={() => moving && target ? chooseTarget(moving, course) : own ? onToggle(course) : onOpen(course)}>
          <span class="catalog-slot-label">
            <b>{current ? (scheduled ? campus : when) : Array.from(course.name).slice(0, 5).join("")}</b>
            {Status && <Status size={11} class="catalog-slot-icon" aria-hidden="true" />}
          </span>
          {span > 1 && <span class="catalog-linked-range">{t("{a}–{b}限", { a: period, b: period + span - 1 })}</span>}
          {current && <small>{scheduled ? teachers : `${campus} · ${teachers}`}</small>}
        </button>
        {movable && <button type="button" class="catalog-move-handle" data-sheet-drag-ignore
          title={t("{name} のクラスを移動", { name: course.name })}
          aria-label={t("{name} のクラスを移動", { name: course.name })}
          aria-pressed={movingId === course.id}
          onPointerDown={(event) => startDrag(event, course)} onPointerMove={moveDrag}
          onPointerUp={(event) => endDrag(event, course)} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
          onClick={(event) => { if (event.detail === 0) setMoving(movingId === course.id ? null : course); }}
          onContextMenu={(event) => event.preventDefault()}>
          <GripHorizontal size={13} aria-hidden="true" />
        </button>}
      </div>
    );
  }

  function coursesAt(day: number, period: number) {
    const key = cellKey(day, period);
    return [...new Map([...(cells.get(key) ?? []), ...(options.get(key) ?? []), ...(moves.get(key) ?? [])].map((c) => [c.id, c])).values()];
  }

  return (
    <div ref={root} class="catalog-timetable">
      {moving && <div class="catalog-move-info">
        <span role="status">{targets.size
          ? t("{name}：緑は空き、赤は重複", { name: moving.name })
          : t("{name}：重複しない移動先がありません", { name: moving.name })}</span>
        <button type="button" onClick={() => setMoving(null)}>{t("キャンセル")}</button>
      </div>}
      {periods.size > 0 && (
        <table class="catalog-week" aria-label={t("{name} の時間割", { name: entry.name })}>
          <thead>
            <tr>
              <th scope="col">{t("時限")}</th>
              {weekdays.map((_, i) => <th key={i + 1} scope="col">{dayName(i + 1)}</th>)}
            </tr>
          </thead>
          <tbody>
            {[...periods].sort((a, b) => a - b).map((period) => (
              <tr key={period}>
                <th scope="row">
                  {t("{p}限", { p: period })}
                  <small class="num">{times[period]?.[0]}</small>
                </th>
                {weekdays.map((_, i) => {
                  const here = coursesAt(i + 1, period);
                  const previous = coursesAt(i + 1, period - 1);
                  if (here.length === 1 && !targets.has(here[0].id) && previous.length === 1 && previous[0].id === here[0].id) return null;
                  let span = 1;
                  if (here.length === 1 && !targets.has(here[0].id)) {
                    while (coursesAt(i + 1, period + span).length === 1 && coursesAt(i + 1, period + span)[0].id === here[0].id) span++;
                  }
                  return <td key={i + 1} rowSpan={span}>{here.map((c) => card(c, true, i + 1, period, span))}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {ghost && createPortal(<div ref={ghostRef} class="catalog-drag-ghost" style={{ width: ghost.width, height: ghost.height, transform: `translate3d(${ghost.x}px, ${ghost.y}px, 0)` }}><b>{ghost.name}</b></div>, document.body)}
      {unplaced.length > 0 && <div class="catalog-unplaced">{unplaced.map((c) => card(c, false))}</div>}
    </div>
  );
});
