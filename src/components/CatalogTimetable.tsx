import { AlertTriangle, Check, GripHorizontal, Trash2 } from "lucide-preact";
import type { JSX } from "preact";
import { createPortal, memo } from "preact/compat";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Entry } from "../lib/catalog";
import { normName } from "../lib/credits";
import { dayName, t } from "../lib/i18n";
import { DAYS, slotLabel, type PeriodTimes } from "../lib/periods";
import { buildCells, cellKey, clashesWith, isUnscheduled } from "../lib/schedule";
import type { Course } from "../lib/types";

interface Props {
  entry: Entry | null;
  sections: Map<string, Course[]>;
  selected: Course[];
  selectedIds: Set<string>;
  cells: Map<string, Course[]>;
  times: PeriodTimes;
  view: "前期" | "後期";
  slot: { day: number; period: number } | null;
  movingId: string | null;
  onMoving: (id: string | null) => void;
  onPreview: (course: Course) => void;
  onChoose: (courses: Course[]) => void;
  onSlot: (day: number, period: number) => void;
  onMove: (from: Course, to: Course) => void;
  onToggle: (course: Course) => void;
}

interface Drag {
  name: string;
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
  entry, sections, selected, selectedIds, cells, times, view, slot, movingId, onMoving, onMove, onToggle, onPreview, onChoose, onSlot,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const trashRef = useRef<HTMLDivElement>(null);
  const suppressClick = useRef(false);
  const [overTrash, setOverTrash] = useState(false);
  const [ghost, setGhost] = useState<{ name: string; width: number; height: number; x: number; y: number } | null>(null);
  const moving = selected.find((c) => c.id === movingId) ?? null;
  const alternatives = moving
    ? (sections.get(normName(moving.name)) ?? []).filter((c) => c.id !== moving.id && c.slots.length > 0 && !isUnscheduled(c) && !selectedIds.has(c.id))
    : (entry?.sections ?? []).filter((c) => !selectedIds.has(c.id) && c.slots.length && !isUnscheduled(c));
  const targets = new Map(alternatives.map((c) => [c.id, c]));
  const moves = buildCells(alternatives, view);
  const offered = useMemo(() => buildCells([...sections.values()].flat(), view), [sections, view]);

  const periods = new Set<number>([1, 2, 3, 4]);
  let saturday = false;
  for (const key of [...cells.keys(), ...offered.keys()]) {
    const [day, period] = key.split("-").map(Number);
    for (let p = 1; p <= period; p++) periods.add(p);
    if (day === 6) saturday = true;
  }
  const weekdays = DAYS.slice(0, saturday ? 6 : 5);

  useEffect(() => () => {
    if (drag.current) cancelAnimationFrame(drag.current.frame);
  }, []);

  function setMoving(course: Course | null) {
    onMoving(course?.id ?? null);
  }

  function targetAt(x: number, y: number) {
    const tile = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-catalog-drop]");
    return tile && root.current?.contains(tile) ? tile.dataset.catalogDrop ?? null : null;
  }

  function trashAt(x: number, y: number) {
    const rect = trashRef.current?.getBoundingClientRect();
    return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  function trackDrag() {
    const active = drag.current;
    if (!active) return;
    const deleting = trashAt(active.x, active.y);
    setOverTrash(deleting);
    if (active.scroll && !deleting) {
      const rect = active.scroll.getBoundingClientRect();
      if (active.x >= rect.left && active.x <= rect.right && active.y >= rect.top - 20 && active.y <= rect.bottom + 20) {
        if (active.y < rect.top + 38) active.scroll.scrollTop -= 9;
        if (active.y > rect.bottom - 38) active.scroll.scrollTop += 9;
      }
    }
    setHovered(targetAt(active.x, active.y));
    if (ghostRef.current) ghostRef.current.style.transform = `translate3d(${active.x - active.offsetX}px, ${active.y - active.offsetY}px, 0)`;
    active.frame = requestAnimationFrame(trackDrag);
  }

  function startDrag(event: JSX.TargetedPointerEvent<HTMLButtonElement>, course: Course) {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    suppressClick.current = false;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const rect = handle.closest(".catalog-slot")!.getBoundingClientRect();
    drag.current = {
      name: course.name,
      pointer: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
      wasMoving: movingId === course.id, moved: false,
      scroll: handle.closest<HTMLElement>(".planner-board-scroll") ?? handle.closest<HTMLElement>(".sheet-body"), frame: 0,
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
      setGhost({ name: active.name, width: active.width, height: active.height, x: active.x - active.offsetX, y: active.y - active.offsetY });
      trackDrag();
    }
  }

  function clearDrag() {
    if (drag.current) cancelAnimationFrame(drag.current.frame);
    drag.current = null;
    setHovered(null);
    setOverTrash(false);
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
    const deleting = active.moved && trashAt(event.clientX, event.clientY);
    const id = targetAt(event.clientX, event.clientY);
    const target = id ? targets.get(id) : undefined;
    suppressClick.current = active.moved;
    clearDrag();
    if (deleting) {
      if (selectedIds.has(course.id)) onToggle(course);
      setMoving(null);
      return;
    }
    if (active.moved && target && movingId === course.id) chooseTarget(course, target);
    if (active.moved && !target) {
      const tile = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("td[data-day]");
      if (tile && root.current?.contains(tile)) chooseSlot(Number(tile.dataset.day), Number(tile.dataset.period));
    }
    if (!active.moved && active.wasMoving) setMoving(null);
  }

  function cancelDrag(event: JSX.TargetedPointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    clearDrag();
    setMoving(null);
  }

  function card(course: Course, day: number, period: number, span: number) {
    const overlaps = (cells.get(cellKey(day, period)) ?? []).filter((c) => c.id !== course.id);
    const classes = ["catalog-slot", "is-selected", movingId === course.id || entry?.key === normName(course.name) ? "is-current" : "is-other", overlaps.length && "is-conflict", span > 1 && "is-linked", movingId === course.id && "is-moving"];
    return (
      <div key={course.id} class={classes.filter(Boolean).join(" ")} data-course={course.id} data-span={span}>
        <button type="button" class="catalog-slot-pick" aria-label={[course.name, slotLabel(course.slots), t("科目の詳細")].join(" · ")}
          title={course.name}
          onPointerDown={(event) => startDrag(event, course)} onPointerMove={moveDrag}
          onPointerUp={(event) => endDrag(event, course)} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
          onContextMenu={(event) => event.preventDefault()}
          onClick={(event) => { if (event.detail !== 0 && suppressClick.current) { suppressClick.current = false; return; } onPreview(course); setMoving(course); }}>
          <span class="catalog-slot-label"><b>{Array.from(course.name).slice(0, 5).join("")}</b>
            {overlaps.length ? <AlertTriangle size={10} aria-hidden="true" /> : <Check size={10} aria-hidden="true" />}
          </span>
        </button>
        <button type="button" class="catalog-move-handle" data-sheet-drag-ignore
          title={t("{name} のクラスを移動", { name: course.name })} aria-label={t("{name} のクラスを移動", { name: course.name })}
          aria-pressed={movingId === course.id}
          onPointerDown={(event) => startDrag(event, course)} onPointerMove={moveDrag}
          onPointerUp={(event) => endDrag(event, course)} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
          onClick={(event) => { if (suppressClick.current) { suppressClick.current = false; return; } if (event.detail === 0) setMoving(movingId === course.id ? null : course); }}
          onContextMenu={(event) => event.preventDefault()}><GripHorizontal size={13} aria-hidden="true" /></button>
      </div>
    );
  }

  function chooseSlot(day: number, period: number) {
    const candidates = moves.get(cellKey(day, period)) ?? [];
    if (!candidates.length) { onSlot(day, period); return; }
    const available = candidates.filter((c) => !clashesWith(c, selected.filter((s) => s.id !== moving?.id && normName(s.name) !== normName(c.name))).length);
    if (available.length !== 1) { onChoose(candidates); return; }
    if (moving) chooseTarget(moving, available[0]);
    else onToggle(available[0]);
  }

  return (
    <div ref={root} class="catalog-timetable">
      {periods.size > 0 && (
        <table class="catalog-week" aria-label={t("予選の時間割")}>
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
                  const key = cellKey(i + 1, period);
                  const here = cells.get(key) ?? [];
                  const previous = cells.get(cellKey(i + 1, period - 1)) ?? [];
                  const canMerge = (p: number) => !moves.has(cellKey(i + 1, p));
                  if (here.length === 1 && previous.length === 1 && previous[0].id === here[0].id && canMerge(period) && canMerge(period - 1)) return null;
                  let span = 1;
                  if (here.length === 1 && canMerge(period)) {
                    while (canMerge(period + span) && (cells.get(cellKey(i + 1, period + span)) ?? []).length === 1 && cells.get(cellKey(i + 1, period + span))![0].id === here[0].id) span++;
                  }
                  const candidates = moves.get(key) ?? [];
                  const collision = candidates.some((c) => here.some((s) => s.id !== moving?.id && normName(s.name) !== normName(c.name)));
                  const label = t("{day}曜 {p}限", { day: dayName(i + 1), p: period });
                  const slotSelected = slot?.day === i + 1 && slot.period >= period && slot.period < period + span;
                  return <td key={i + 1} rowSpan={span} class={(candidates.length ? collision ? "planner-option is-option-conflict" : "planner-option is-option-free" : "") + (candidates.some((c) => c.id === hovered) ? " is-hovered" : "") + (slotSelected ? " is-slot-selected" : "")}
                    data-catalog-drop={moving && candidates.length === 1 ? candidates[0].id : undefined} data-day={i + 1} data-period={period}>
                    <button type="button" class="planner-cell" aria-pressed={slotSelected} aria-label={`${label} ${candidates.length ? t(collision ? "時間が重複" : "選べる時間") : t("この時間の科目を探す")}`} onClick={() => chooseSlot(i + 1, period)} />
                    {here.map((c) => card(c, i + 1, period, span))}
                  </td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {moving && <div class="catalog-move-info">
        <span role="status">{targets.size
          ? t("{name}：緑は空き、赤は重複", { name: moving.name })
          : `${moving.name} · ${t("ここにドラッグして削除")}`}</span>
        <button type="button" onClick={() => setMoving(null)}>{t("キャンセル")}</button>
      </div>}
      {ghost && createPortal(<>
        <div ref={trashRef} class={"catalog-drag-trash" + (overTrash ? " is-hovered" : "")} role="status"><Trash2 size={20} aria-hidden="true" /><b>{t("ここにドラッグして削除")}</b></div>
        <div ref={ghostRef} class={"catalog-drag-ghost" + (overTrash ? " is-deleting" : "")} style={{ width: ghost.width, height: ghost.height, transform: `translate3d(${ghost.x}px, ${ghost.y}px, 0)` }}><b>{ghost.name}</b></div>
      </>, document.body)}
    </div>
  );
});
