import { flagsOf, type Marks } from "./alerts";
import { useEffect, useState } from "preact/hooks";
import { type CampusPlace, type CampusPlan, funabashiPlace } from "./campus";
import { roomOf } from "./data";
import type { PeriodTimes } from "./periods";
import { isUnscheduled } from "./schedule";
import type { Course } from "./types";

export interface DuskLesson {
  course: Course;
  startsAt: number;
  endsAt: number;
  firstPeriod: number;
  lastPeriod: number;
  online: boolean;
  place: CampusPlace | null;
}

export interface CampusTrip extends CampusPlan {
  key: string;
  startsAt: number;
  availableAt?: number;
}

export function lessonsOn(courses: Course[], times: PeriodTimes, marks: Marks, date: string, weekday: number): DuskLesson[] {
  const lessons: DuskLesson[] = [];
  for (const course of courses) {
    if (isUnscheduled(course)) continue;
    const regular = course.sessions.filter((session) => session.kind === "regular" && session.date);
    const today = regular.find((session) => session.date === date);
    if (regular.length && !today) continue;
    const flags = today && flagsOf(course, today, marks);
    if (flags?.cancel) continue;
    const online = flags?.online ?? course.classFormat === "オンライン";
    const place = online ? null : funabashiPlace(course.campus, roomOf(course));
    // 振替日で曜日が異なる場合、元の曜日が一つに決まる科目だけ時限を流用する。
    const days = new Set(course.slots.map((slot) => slot.day));
    const meetingDay = !days.has(weekday) && today && days.size === 1 ? course.slots[0].day : weekday;
    const periods = [...new Set(course.slots.filter((slot) => slot.day === meetingDay && times[slot.period]).map((slot) => slot.period))].sort((a, b) => a - b);
    for (const period of periods) {
      const startsAt = Date.parse(`${date}T${times[period][0]}:00+09:00`);
      const endsAt = Date.parse(`${date}T${times[period][1]}:00+09:00`);
      const previous = lessons[lessons.length - 1];
      if (previous?.course === course && period === previous.lastPeriod + 1) {
        previous.lastPeriod = period;
        previous.endsAt = Math.max(previous.endsAt, endsAt);
      } else {
        lessons.push({ course, startsAt, endsAt, firstPeriod: period, lastPeriod: period, online, place });
      }
    }
  }
  return lessons.sort((a, b) => a.startsAt - b.startsAt || a.endsAt - b.endsAt);
}

export function currentAndNext(lessons: DuskLesson[], now: number) {
  const active = lessons.filter((lesson) => lesson.startsAt <= now && now < lesson.endsAt);
  const current = active[0];
  const next = lessons.find((lesson) => lesson.startsAt > now);
  const previous = lessons.reduce<DuskLesson | undefined>((found, lesson) =>
    lesson.endsAt <= now && (!found || found.endsAt <= lesson.endsAt) ? lesson : found, undefined);
  return { current, next, previous, activeCount: active.length };
}

const MINUTE = 60_000;
const DEPARTURE_BUFFER = 2 * MINUTE;
const CLASS_GRACE = 10 * MINUTE;
export const graceDeadline = (startsAt: number) => startsAt + CLASS_GRACE;

export function arrivalTiming(startsAt: number, seconds: number, now: number, availableAt?: number) {
  const duration = seconds * 1000;
  const recommended = Math.floor((startsAt - duration - DEPARTURE_BUFFER) / MINUTE) * MINUTE;
  const latest = graceDeadline(startsAt);
  const departure = Math.max(now, availableAt ?? now);
  const arrival = departure + duration;
  const status = departure < recommended ? "buffered" : arrival <= startsAt ? "onTime" : arrival < latest ? "grace" : "late";
  return { recommended, latest, arrival, status, afterClass: departure > now };
}

const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tokyo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const classTime = (time: number) => timeFormat.format(time);

export function useDuskClock(active = true) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const tick = () => { if (!document.hidden) setNow(Date.now()); };
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [active]);
  return now;
}
