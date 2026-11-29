import { ArrowUpRight, CalendarDays, ClipboardList, GraduationCap, MapPin } from "lucide-preact";
import type { ComponentChildren } from "preact";
import { useMemo } from "preact/hooks";
import { tokyoToday, tokyoWeekday, type Marks } from "../lib/alerts";
import { campusRoute, campusTravel, outdoorMinutes, type CampusPlan } from "../lib/campus";
import { classTime, currentAndNext, lessonsOn, useDuskClock, type CampusTrip, type DuskLesson } from "../lib/dusk";
import { dateLabel, t } from "../lib/i18n";
import { dayLabel, type PeriodTimes } from "../lib/periods";
import type { Course } from "../lib/types";
import { CampusCanvas, TripTimes, placeLabel, useCampusData } from "./CampusMap";

export type DuskMapEdit = { key: string; plan: CampusPlan };
export type ScheduleMode = "today" | "week";
export type DuskPage = "schedule" | "quests" | "grades";

interface Props {
  courses: Course[];
  times: PeriodTimes;
  marks: Marks;
  activePlan: boolean;
  mode: ScheduleMode;
  page: DuskPage;
  edit: DuskMapEdit | null;
  reminders: ComponentChildren;
  onMode: (mode: ScheduleMode) => void;
  onMap: (trip: CampusTrip | null) => void;
  onCourse: (lesson: DuskLesson, day: number) => void;
  onPage: (page: DuskPage) => void;
}

const EMPTY_PLAN: CampusPlan = { from: null, to: null };

export function DuskHome({ courses, times, marks, activePlan, mode, page, edit, reminders, onMode, onMap, onCourse, onPage }: Props) {
  const now = useDuskClock();
  const date = tokyoToday(new Date(now));
  const day = tokyoWeekday(new Date(now));
  const lessons = useMemo(() => activePlan ? lessonsOn(courses, times, marks, date, day) : [], [activePlan, courses, times, marks, date, day]);
  const { current, next, previous, activeCount } = currentAndNext(lessons, now);
  const focus = current ?? next;
  const target = next ?? current;
  const conflict = activeCount > 1 || (target && lessons.some((lesson) => lesson !== target && lesson.startsAt === target.startsAt));
  const { data } = useCampusData();

  let trip: CampusTrip | null = null;
  if (target?.place && !conflict) {
    const key = `${target.course.id}:${target.startsAt}`;
    const origin = current && current !== target ? current : previous;
    const plan = edit?.key === key ? edit.plan : { from: origin?.place ?? null, to: target.place };
    trip = { ...plan, key, startsAt: target.startsAt, availableAt: current !== target ? current?.endsAt : undefined };
  }
  const plan = trip ?? (edit?.key === "" ? edit.plan : EMPTY_PLAN);
  const from = plan.from?.building ?? 0;
  const to = plan.to?.building ?? 0;
  const route = data && from && to ? campusRoute(data, from, to) : null;
  const travel = campusTravel(plan, route);

  return (
    <>
      {page === "schedule" && <div class="dusk-day-head">
        <span class="dusk-date num">{mode === "today" ? dateLabel(date) : t("週間時間割")}</span>
        <div class="dusk-mode" role="group" aria-label={t("時間割の表示")}>
          <button type="button" aria-pressed={mode === "today"} onClick={() => onMode("today")}>{t("今日")}</button>
          <button type="button" aria-pressed={mode === "week"} onClick={() => onMode("week")}>{t("今週")}</button>
        </div>
      </div>}
      {page === "schedule" && mode === "today" && (
        <section aria-label={t("今日の授業")} class="dusk-daily">
          {focus ? (
            <div class="dusk-hero">
              <span class="dusk-lesson-state">{t(current ? "授業中" : "次の授業")}</span>
              <button type="button" class="dusk-course-title" onClick={() => onCourse(focus, day)}>{focus.course.name}</button>
              <p class="dusk-countdown" role="timer"><span>{t(current ? "終了まで" : "開始まで")}</span> <strong class="num">{remaining((current ? focus.endsAt : focus.startsAt) - now)}</strong></p>
              <div class="dusk-hero-bottom">
                <span><b class="num">{classTime(focus.startsAt)}–{classTime(focus.endsAt)}</b><small>{lessonLocation(focus)}</small></span>
                {trip?.to && <button type="button" class="dusk-go" onClick={() => onMap(trip)}>{t("{n}号館へ", { n: trip.to.building })} <ArrowUpRight size={15} aria-hidden="true" /></button>}
              </div>
            </div>
          ) : <p class="dusk-empty">{t(!activePlan ? "現在の学年で授業の残り時間を表示します。" : lessons.length ? "今日の授業は終了しました。" : "今日の授業はありません。")}</p>}
          {current && next && <p class="dusk-following"><span>{t("次の授業")} {classTime(next.startsAt)} · {next.course.name}</span><b class="num" role="timer">{t("開始まで")} {remaining(next.startsAt - now)}</b></p>}
          {activeCount > 1 && <p class="dusk-empty">{t("同じ時間に複数の授業があります。")}</p>}
          {reminders}
          {!!lessons.length && <ol class="dusk-agenda">
            {lessons.map((lesson) => <li key={`${lesson.course.id}:${lesson.startsAt}`}>
              <button class={lesson === focus ? "active" : ""} type="button" onClick={() => onCourse(lesson, day)}>
                <span class="num"><b>{classTime(lesson.startsAt)}</b>{lesson.lastPeriod > lesson.firstPeriod && <small>– {classTime(lesson.endsAt)}</small>}</span>
                <span><b>{lesson.course.name}</b><small>{lessonLocation(lesson) || `${dayLabel(day)} · ${t("{p}限", { p: lesson.firstPeriod })}`}</small></span>
              </button>
            </li>)}
          </ol>}
        </section>
      )}
      {page === "schedule" && mode === "week" && reminders}
      <footer class="dusk-dock">
        <div class="dusk-dock-in">
          <div class="dusk-map-row">
            <button type="button" class="dusk-minimap" aria-label={t("船橋キャンパスマップを開く")} onClick={() => onMap(trip)}>
              {data ? <CampusCanvas data={data} from={from} to={to} mini dusk /> : <MapPin size={19} aria-hidden="true" />}
              <span class="dusk-map-open" aria-hidden="true">+</span>
            </button>
            <div class="dusk-route-copy">
              <b>{plan.from && plan.to ? <>{placeLabel(plan.from)} → {placeLabel(plan.to)}</> : plan.to ? placeLabel(plan.to) : t("船橋キャンパスマップ")}</b>
              {travel ? <span>{t("徒歩約 {n} 分", { n: travel.minutes })}</span> : route ? <span>{t("屋外だけで約 {n} 分", { n: outdoorMinutes(route.meters) })}</span> : null}
              {trip && <TripTimes trip={trip} travel={travel} now={now} />}
              {plan.to && !plan.from && <span>{t("地図で出発地点を選ぶ")}</span>}
              {plan.from && plan.to && (plan.from.floor === null || plan.to.floor === null) && <span>{t("地図で階を選ぶ")}</span>}
              {data && <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>}
            </div>
          </div>
          <nav class="dusk-nav" aria-label={t("時間割のメニュー")}>
            <button type="button" aria-current={page === "schedule" ? "page" : undefined} onClick={() => onPage("schedule")}><CalendarDays size={17} aria-hidden="true" />{t("時間割")}</button>
            <button type="button" aria-current={page === "quests" ? "page" : undefined} onClick={() => onPage("quests")}><ClipboardList size={17} aria-hidden="true" />{t("任務")}</button>
            <button type="button" aria-current={page === "grades" ? "page" : undefined} onClick={() => onPage("grades")}><GraduationCap size={18} aria-hidden="true" />{t("成績")}</button>
          </nav>
        </div>
      </footer>
    </>
  );
}

function remaining(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  if (seconds < 60) return t("{s}秒", { s: seconds });
  const minutes = Math.ceil(seconds / 60);
  return minutes < 60 ? t("{m}分", { m: minutes }) : t("{h}時間 {m}分", { h: Math.floor(minutes / 60), m: minutes % 60 });
}

function lessonLocation(lesson: DuskLesson): string {
  if (lesson.online) return t("オンライン");
  if (lesson.place) return [placeLabel(lesson.place), lesson.place.room && t("教室 {room}", { room: lesson.place.room })].filter(Boolean).join(" · ");
  return [lesson.course.campus, lesson.course.room && !/^0+$/.test(lesson.course.room) ? lesson.course.room : null].filter(Boolean).join(" · ");
}
