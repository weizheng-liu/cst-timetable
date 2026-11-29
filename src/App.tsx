import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AlertTriangle, Award, ClipboardList, Flag, GraduationCap, ImagePlus, Languages, LayoutList, MapPin, Smartphone, CalendarPlus, ChevronRight, Clock, Download, MoreHorizontal, Palette, Search, Target, Upload, RotateCcw } from "lucide-preact";
import { ConflictResolve } from "./components/ConflictResolve";
import { GradesPanel } from "./components/Grades";
import { SearchPanel } from "./components/SearchPanel";
import { ImportPanel } from "./components/ImportPanel";
import { CatalogPanel } from "./components/CatalogPanel";
import { InstallPanel } from "./components/InstallPanel";
import { CustomDetail } from "./components/CustomDetail";
import { ShotImportPanel } from "./components/ShotImportPanel";
import { TargetsPanel } from "./components/Target";
import { Seg } from "./components/Seg";
import { openQuest, QuestDetail, QuestPanel, QuestStrip, QUEST_LABEL } from "./components/Quests";
import { CornerCharas, GenshinTools, Primogem, WishIntro } from "./components/Genshin";
import { addAsset, allAssets, charaFor, isBuiltin, loadPrefs, removeAsset, savePrefs, shrink, type Asset, type GenshinPrefs } from "./lib/assets";
import { CanvasError, clearDetailCache, fetchCanvas, isStale, loadCanvas, saveCanvas, type CanvasConfig } from "./lib/canvas";
import { inWindow, matchCourse, questByCourse, questFromAlert, sortQuests, type Quest } from "./lib/quests";
import { cumulativeGpa, focusOf, predictGpa, withPick, type Emph, type Letter } from "./lib/strategy";
import { useInstall } from "./lib/pwa";
import { customToCourse, isCustomId, newCustomId, type CustomCourse } from "./lib/custom";
import { entriesFromHash, type Entry } from "./lib/importer";
import { setNote, tokyoToday, tokyoWeekday, toggleMark, upcoming, type Alert } from "./lib/alerts";
import { gradeKey, groupTag, mergeEarned, summarize } from "./lib/grades";
import { planRequired } from "./lib/autoplan";
import { DuskBackgroundPicker, PeriodEditor, ThemePicker } from "./components/Settings";
import { Grid, GridSkeleton, ScopeTrace } from "./components/Grid";
import { Sheet } from "./components/Sheet";
import { SlotPicker } from "./components/SlotPicker";
import { CourseDetail } from "./components/CourseDetail";
import { CampusMap } from "./components/CampusMap";
import { DuskHome, type DuskMapEdit, type DuskPage, type ScheduleMode } from "./components/DuskHome";
import { Credits } from "./components/Credits";
import { Setup } from "./components/Setup";
import { categoryOf, loadCommon, loadDept, loadIndex, loadRequirements, roomOf } from "./lib/data";
import { funabashiBuilding, funabashiPlace, type CampusPlace } from "./lib/campus";
import type { CampusTrip } from "./lib/dusk";
import { duskBackground, type DuskBackground } from "./lib/dusk-backgrounds";
import { eligibleFor, homeCampusOf, type Eligible } from "./lib/eligibility";
import { normName, progress, reqIndex } from "./lib/credits";
import { alternativesFor, resolveOptions, slotText, type ResolveOption } from "./lib/resolve";
import { buildIcs } from "./lib/ics";
import { resolveTimes } from "./lib/periods";
import { useBackButton } from "./lib/backnav";
import { LANGS, dayName, k, locale, setLang, t, tv } from "./lib/i18n";
import { buildCells, cellKey, clashesWith, coursesAt, findConflicts, inTerm, isUnscheduled, termsOverlap } from "./lib/schedule";
import { allPlans, download, exportJson, loadPhoto, sanitize, switchPlan, viewGradeOf, savePhoto, shrinkImage, usePersistentState, type Theme } from "./lib/store";
import type { Course, DataIndex, DeptFile, Requirements } from "./lib/types";

type Panel = { kind: "slot"; day: number; period: number } | { kind: "detail"; id: string; focus?: { day: number; period: number } } | { kind: "credits" } | { kind: "menu" } | { kind: "plan" } | { kind: "profile" } | { kind: "times" } | { kind: "theme" } | { kind: "resolve"; day: number; period: number } | { kind: "grades" } | { kind: "search"; q: string } | { kind: "import"; codes: Entry[] | null } | { kind: "catalog" } | { kind: "install" } | { kind: "shot" } | { kind: "lang" } | { kind: "goal" } | { kind: "quests" } | { kind: "quest"; id: string } | { kind: "campus"; destination?: number; place?: CampusPlace; trip?: CampusTrip; fromDock?: boolean };

export function App() {
  const [st, setSt] = usePersistentState();
  setLang(st.lang); // 画面の文はこの言語で描く（子の部品も同じ描画の中で t() を呼ぶ）
  const [index, setIndex] = useState<DataIndex | null>(null);
  const [dept, setDept] = useState<DeptFile | null>(null);
  const [req, setReq] = useState<Requirements | null>(null);
  const [common, setCommon] = useState<Course[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [stack, setStack] = useState<Panel[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const [duskMode, setDuskMode] = useState<ScheduleMode>("today");
  const [showAllPeriods, setShowAllPeriods] = useState(false);
  const [duskPage, setDuskPage] = useState<DuskPage>("schedule");
  const [duskEdit, setDuskEdit] = useState<DuskMapEdit | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const install = useInstall();

  const say = (msg: string, extra: Omit<Toast, "msg"> = {}) => {
    const t: Toast = { msg, ...extra };
    setToast(t);
    setTimeout(() => setToast((x) => (x === t ? null : x)), extra.undo ? 5000 : 2400);
  };

  // ブックマークレットから #import=J31D,... で開かれたとき。読んだらすぐ URL から消す
  const [pendingImport, setPendingImport] = useState<Entry[] | null>(() => entriesFromHash(location.hash));
  useEffect(() => {
    if (pendingImport) history.replaceState(null, "", location.pathname + location.search);
  }, []);

  useEffect(() => {
    loadIndex().then((ix) => {
      setIndex(ix);
      loadCommon(ix).then(setCommon);
    }, (e) => setError(String(e)));
  }, []);

  const [photo, setPhoto] = useState<string | null>(loadPhoto);
  useTheme(st.theme, photo, st.photoDim, st.duskBackground);
  // 原神テーマの背景・キャラ（端末の IndexedDB）と小さな設定
  const genshin = st.theme === "genshin";
  const dusk = st.theme === "dusk";
  const [assets, setAssets] = useState<Asset[]>([]);
  const [gp, setGpState] = useState<GenshinPrefs>(loadPrefs);
  const setGp = (p: GenshinPrefs) => (savePrefs(p), setGpState(p));
  useEffect(() => {
    if (genshin) allAssets(gp.hidden).then(setAssets);
  }, [genshin, gp.hidden.join()]);
  const charas = assets.filter((a) => a.kind === "chara");
  const bgData = genshin && gp.bg ? assets.find((a) => a.id === gp.bg)?.data ?? null : null;
  useEffect(() => {
    const r = document.documentElement.style;
    if (bgData) r.setProperty("--gs-bg", `url("${bgData}")`);
    else r.removeProperty("--gs-bg");
  }, [bgData]);
  // Canvas（中継サーバー経由）。トークンと取得した予定はこの端末だけ
  const [canvas, setCanvasState] = useState<CanvasConfig>(loadCanvas);
  const setCanvas = (c: CanvasConfig) => (saveCanvas(c), setCanvasState(c));
  const [syncing, setSyncing] = useState(false);
  const canvasRef = useRef(canvas);
  canvasRef.current = canvas;
  // 設定を変える（連携解除・トークン差し替え）たびに世代を進め、古い同期の結果は捨てる
  const canvasGen = useRef(0);
  const syncingGen = useRef(-1);
  const syncCanvas = async (cfg: CanvasConfig = canvasRef.current) => {
    const my = canvasGen.current;
    if (!cfg.token || syncingGen.current === my) return;
    syncingGen.current = my;
    setSyncing(true);
    try {
      const items = await fetchCanvas(cfg, tokyoToday());
      if (canvasGen.current === my) {
        clearDetailCache();
        setCanvas({ ...cfg, items, syncedAt: new Date().toISOString(), error: null });
      }
    } catch (e) {
      if (canvasGen.current === my) setCanvas({ ...cfg, error: e instanceof CanvasError ? e.code : "other" });
    } finally {
      if (canvasGen.current === my) {
        syncingGen.current = -1;
        setSyncing(false);
      }
    }
  };
  // 起動時・画面に戻ったとき・開きっぱなしなら 5 分ごとに、30 分たっていれば同期（トークン切れは自動では再試行しない）
  useEffect(() => {
    const tick = () => {
      const c = canvasRef.current;
      if (c.token && c.error !== "token" && isStale(c) && document.visibilityState !== "hidden") syncCanvas(c);
    };
    tick();
    const id = setInterval(tick, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const times = useMemo(() => resolveTimes(st.periodTimes), [st.periodTimes]);

  const profile = st.profile;
  useEffect(() => {
    if (!index || !profile) return;
    setDept(null);
    loadDept(index.year, profile.dept).then(setDept, (e) => setError(String(e)));
    loadRequirements(profile.entryYear, profile.dept).then(setReq);
  }, [index, profile?.dept, profile?.entryYear]);

  // 学科の科目 + その学生が履修できる共通・教養科目
  const allCourses = useMemo(() => {
    const own = dept?.courses ?? [];
    const ids = new Set(own.map((c) => c.id));
    return [...own, ...common.filter((c) => !ids.has(c.id)), ...st.custom.map(customToCourse)];
  }, [dept, common, st.custom]);
  // 4 年計画：表示中の学年（在籍学年とは別に 1〜4 年を切り替えられる）
  const viewGrade = viewGradeOf(st);
  const nowGrade = profile?.grade ?? 1;
  const maxGrade = Math.max(4, nowGrade);
  const homeCampus = useMemo(() => homeCampusOf(dept?.courses ?? [], viewGrade), [dept, viewGrade]);
  const statusOf = useMemo(() => {
    const m = new Map<string, Eligible>();
    for (const c of allCourses) m.set(c.id, profile && !isCustomId(c.id) ? eligibleFor(c, profile.dept, viewGrade, homeCampus) : "yes");
    return (c: Course) => m.get(c.id) ?? "no";
  }, [allCourses, profile?.dept, viewGrade, homeCampus]);
  const byId = useMemo(() => new Map(allCourses.map((c) => [c.id, c])), [allCourses]);
  // 今学期の科目一覧：取れる科目＋別キャンパスで開講される同じ条件の科目
  const catalogCourses = useMemo(
    () =>
      profile
        ? allCourses.filter((c) => {
            if (!inTerm(c, st.view)) return false;
            const s = statusOf(c);
            if (s === "yes" || s === "maybe") return true;
            if (s !== "no" || !c.campus || c.campus === homeCampus) return false;
            const e = eligibleFor(c, profile.dept, viewGrade, null);
            return e === "yes" || e === "maybe";
          })
        : [],
    [allCourses, st.view, statusOf, profile?.dept, viewGrade, homeCampus],
  );
  const selected = useMemo(() => st.selected.map((id) => byId.get(id)).filter(Boolean) as Course[], [st.selected, byId]);
  const rIdx = useMemo(() => reqIndex(req), [req]);
  const reqOf = (c: Course) => rIdx.get(normName(c.name));
  const category = (c: Course) => categoryOf(c, reqOf(c));
  const isRequired = (c: Course) => !!reqOf(c)?.required;
  // 「移す」先として勧めるのは履修条件を満たすと判定できたクラスだけ（要確認は勧めない）
  const canTake = (c: Course) => statusOf(c) === "yes";

  const view = st.view;
  const cells = useMemo(() => buildCells(selected, view), [selected, view]);
  const offered = useMemo(() => {
    const s = new Set<string>();
    for (const c of allCourses) {
      const st = statusOf(c);
      if (inTerm(c, view) && (st === "yes" || st === "maybe")) for (const x of c.slots) s.add(cellKey(x.day, x.period));
    }
    return s;
  }, [allCourses, view, statusOf]);
  const conflicts = useMemo(() => findConflicts(selected), [selected]);
  const termConflicts = conflicts.filter((c) => c.term === view);
  const termCredits = selected.filter((c) => inTerm(c, view)).reduce((s, c) => s + (c.credits || 0), 0);
  // 成績（端末内のみ）。合格済みの科目は「取得予定」から外し、区分別の修得単位に足す
  const gs = useMemo(() => summarize(st.grades, req), [st.grades, req]);
  // 今学期（表示中の学年・学期）の科目と、科目ごとの目標評価から出す予測 GPA
  const termCourses = useMemo(() => selected.filter((c) => inTerm(c, view)), [selected, view]);
  const targetOf = (c: Course): Letter | null => st.targets[gradeKey(c.name)] ?? null;
  const setTarget = (c: Course, g: Letter | null) =>
    setSt((s) => {
      const targets = { ...s.targets };
      if (g) targets[gradeKey(c.name)] = g;
      else delete targets[gradeKey(c.name)];
      return { ...s, targets };
    });
  const termTargets = termCourses.map((c) => ({ name: c.name, credits: c.credits, goal: targetOf(c) }));
  const pred = predictGpa(termTargets);
  const emphOf = (c: Course): Emph | null => st.emph[gradeKey(c.name)] ?? null;
  const setEmph = (c: Course, e: Emph | null) =>
    setSt((s) => {
      const emph = { ...s.emph };
      if (e) emph[gradeKey(c.name)] = e;
      else delete emph[gradeKey(c.name)];
      return { ...s, emph };
    });
  const focusFor = (c: Course) => withPick(focusOf(c, isRequired(c)), emphOf(c));
  const retake = useMemo(() => new Set(gs.failedRequired.map((r) => gradeKey(r.name))), [gs]);
  const isRetake = (c: Course) => retake.has(gradeKey(c.name));
  // 単位・卒業要件は全学年の計画を合算する（同じ科目名は 1 回だけ数える）
  const plans = useMemo(() => allPlans(st), [st.plans, st.selected, st.planGrade, profile?.grade]);
  const plannedAll = useMemo(() => {
    const seen = new Set<string>();
    const out: Course[] = [];
    for (const ids of Object.values(plans))
      for (const id of ids) {
        const c = byId.get(id);
        if (c && !seen.has(gradeKey(c.name))) seen.add(gradeKey(c.name)), out.push(c);
      }
    return out;
  }, [plans, byId]);
  const creditsOfYear = (g: number) => (plans[g] ?? []).reduce((n, id) => n + (byId.get(id)?.credits ?? 0), 0);
  const countSelected = plannedAll.filter((c) => !gs.passed.has(gradeKey(c.name)));
  const earnedAll = useMemo(() => mergeEarned(st.earned, gs.earnedByGroup), [st.earned, gs]);
  const plannedYear = countSelected.reduce((s, c) => s + (c.credits || 0), 0);
  const pr = req ? progress(req, countSelected, earnedAll, gs.passed) : null;
  const earnedTotal = (pr?.earnedTotal ?? 0) + gs.earnedUnmatched;
  const groupOf = (c: Course) => {
    const rc = reqOf(c);
    return rc ? groupTag(rc, req) : null;
  };
  // 必修の一括追加（卒業要件データがある学科だけ。現在は電子工学科・精密機械工学科の 2025 年度入学）
  const reqPlan = useMemo(
    () =>
      req && profile
        ? planRequired(req, allCourses, selected, viewGrade, profile.dept, (c) => statusOf(c) === "yes" || (statusOf(c) === "otherGrade" && retake.has(gradeKey(c.name))), gs.passed, retake)
        : null,
    [req, viewGrade, allCourses, selected, statusOf, gs, retake],
  );
  // 試験・次回オンラインの目印（在籍学年の時間割だけ。先の学年は日付が合わない）
  const [today, setToday] = useState(tokyoToday);
  useEffect(() => {
    const update = () => setToday(tokyoToday());
    const timer = window.setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", update); };
  }, []);
  const showAlerts = viewGrade === nowGrade;
  const alertsOf = (c: Course, d: number): Alert[] => (showAlerts ? upcoming(c, today, st.marks, c.slots.some((s) => s.day !== d) ? d : undefined) : []);
  const reminderCourses = useMemo(() => (plans[nowGrade] ?? []).map((id) => byId.get(id)).filter((c): c is Course => !!c), [plans, nowGrade, byId]);
  // 表示中の学年・テーマにかかわらず、在籍学年と Canvas の予定を追跡する。
  const quests = useMemo(() => {
    const local = reminderCourses.flatMap((c) => upcoming(c, today, st.marks, undefined, true)).map(questFromAlert);
    const remote: Quest[] = canvas.token
      ? canvas.items.map((i) => {
          const course = matchCourse(i.course, reminderCourses);
          return { key: `cv:${i.id}`, kind: i.kind, title: i.title, date: i.date, time: i.time, course, courseLabel: i.course, url: i.url, done: i.done, source: "canvas" as const, canvasId: i.id };
        })
      : [];
    return sortQuests([...local, ...remote].filter((q) => inWindow(q, today)));
  }, [reminderCourses, st.marks, today, canvas]);
  const questMap = useMemo(() => questByCourse(showAlerts ? quests.filter((q) => genshin || q.source === "canvas") : []), [quests, genshin, showAlerts]);
  // 今日 S を目標にした科目（原神テーマの祈願演出）
  const wishCourse = useMemo(() => {
    if (!genshin || !gp.wish || gp.wishSeen === today || viewGrade !== nowGrade) return null;
    const wd = tokyoWeekday();
    return termCourses.filter((c) => targetOf(c) === "S" && c.slots.some((x) => x.day === wd)).sort((a, b) => Math.min(...a.slots.filter((x) => x.day === wd).map((x) => x.period)) - Math.min(...b.slots.filter((x) => x.day === wd).map((x) => x.period)))[0] ?? null;
  }, [genshin, gp, today, termCourses, st.targets]);
  const failedOpen = gs.failedRequired.filter((r) => !selected.some((c) => gradeKey(c.name) === gradeKey(r.name)));

  const maxPeriod = Math.max(6, ...allCourses.flatMap((c) => c.slots.map((s) => s.period)));
  const lastVisiblePeriod = Math.max(4, ...Array.from(cells.keys(), (key) => Number(key.split("-")[1])));
  const visiblePeriods = showAllPeriods ? maxPeriod : lastVisiblePeriod;
  const hasHiddenPeriods = lastVisiblePeriod < maxPeriod;
  const hiddenRange = lastVisiblePeriod + 1 === maxPeriod ? `${maxPeriod}` : `${lastVisiblePeriod + 1}–${maxPeriod}`;
  // 土曜は授業を入れていなければ畳んで、平日の列を広くする（ボタンで出せる）
  const satUsed = selected.some((c) => inTerm(c, view) && !isUnscheduled(c) && c.slots.some((x) => x.day === 6));
  const floating = selected.filter((c) => inTerm(c, view) && isUnscheduled(c));
  const days = satUsed || st.showSat ? 6 : 5;

  const toggle = (c: Course) => {
    const on = st.selected.includes(c.id);
    if (!on) {
      const clash = clashesWith(c, selected);
      if (clash.length) say(t("{name} と時間が重なっています", { name: clash[0].name }));
    }
    setSt((s) => ({ ...s, selected: on ? s.selected.filter((x) => x !== c.id) : [...s.selected, c.id], dataYear: index?.year ?? s.dataYear }));
  };

  function pickCatalogSection(course: Course) {
    const on = st.selected.includes(course.id);
    const name = normName(course.name);
    const sameSubject = (c: Course) => normName(c.name) === name && termsOverlap(c.term, course.term);
    if (!on && !isUnscheduled(course)) {
      const clash = clashesWith(course, selected.filter((c) => !sameSubject(c) && !isUnscheduled(c)));
      if (clash.length) say(t("{name} と時間が重なっています", { name: clash[0].name }));
    }
    setSt((s) => {
      const current = s.selected.includes(course.id);
      const keep = s.selected.filter((id) => {
        if (current) return id !== course.id;
        const other = byId.get(id);
        return !other || !sameSubject(other);
      });
      return { ...s, selected: current ? keep : [...keep, course.id], dataYear: index?.year ?? s.dataYear };
    });
  }

  function moveCourse(from: Course, to: Course) {
    const replace = (oldId: string, newId: string) => setSt((s) => {
      if (!s.selected.includes(oldId) || s.selected.includes(newId)) return s;
      return { ...s, selected: s.selected.map((id) => id === oldId ? newId : id) };
    });
    replace(from.id, to.id);
    say(t("{name}を{slot}に移しました", { name: from.name, slot: slotText(to.slots) }), {
      undo: () => replace(to.id, from.id), moved: to.id,
    });
  }

  const dataReady = !!profile && !!dept && common.length > 0;
  useEffect(() => {
    if (pendingImport && dataReady) {
      setStack([{ kind: "import", codes: pendingImport }]);
      setPendingImport(null);
    }
  }, [pendingImport, dataReady]);

  const push = (p: Panel) => setStack((s) => [...s, p]);
  const pop = () => setStack((s) => s.slice(0, -1));
  const close = () => setStack([]);
  // スマホの戻る = アプリの中の 1 つ前へ。ホームでは 2 回で終了
  useBackButton(stack.length, pop, () => say(t("もう一度戻ると終了します")));
  const top = stack[stack.length - 1];
  const schedulePage = !dusk || duskPage === "schedule";
  const showGrid = !dusk || (schedulePage && duskMode === "week");

  // ---------------------------------------------------------------- render

  if (error)
    return (
      <div class="app">
        <div class="banner coral" style={{ marginTop: 40 }}>
          <AlertTriangle size={16} />
          <div>{t("データを読み込めませんでした。時間をおいて再読み込みしてください。")}（{error}）</div>
        </div>
      </div>
    );

  if (index && !profile)
    return (
      <div class="app">
        <Setup index={index} initial={null} onDone={(p) => setSt((s) => ({ ...s, profile: p }))} />
      </div>
    );

  const deptName = index?.departments.find((d) => d.code === profile?.dept)?.name ?? "";
  const termPicker = {
    label: t("学期"),
    value: view,
    onChange: (v: typeof view) => setSt((s) => ({ ...s, view: v })),
    items: [
      { v: "前期" as const, label: tv("前期") },
      { v: "後期" as const, label: tv("後期") },
    ],
  };
  const yearPicker = {
    label: t("学年ごとの時間割"),
    value: viewGrade,
    onChange: (g: number) => setSt((s) => switchPlan(s, g)),
    items: Array.from({ length: maxGrade }, (_, i) => i + 1).map((g) => ({
      v: g,
      label: t("{n}年", { n: g }),
      aria: `${t("{n}年", { n: g })}${g === nowGrade ? ` ${t("在籍")}` : g < nowGrade ? ` ${t("履修済")}` : ""}${creditsOfYear(g) ? ` ${creditsOfYear(g)}${t("単位")}` : ""}`,
      mark: g === nowGrade ? ("now" as const) : g < nowGrade ? ("past" as const) : undefined,
    })),
  };
  const profileMenuItem = (
    <MenuItem
      icon={<GraduationCap size={18} />}
      title={t("学科・学年・入学年度")}
      sub={`${deptName || "—"} · ${t("{n}年", { n: profile?.grade ?? "-" })} · ${t("{y}年度入学", { y: profile?.entryYear ?? "" })}`}
      onClick={() => push({ kind: "profile" })}
    />
  );
  const reminders = <QuestStrip
    quests={quests}
    today={today}
    syncing={syncing}
    lore={genshin}
    onOpen={(q) => openQuest(q, (c) => setStack([{ kind: "detail", id: c.id }]), (id) => setStack([{ kind: "quest", id }]))}
    onAll={() => {
      if (dusk) { setDuskPage("quests"); window.scrollTo(0, 0); }
      else setStack([{ kind: "quests" }]);
    }}
  />;

  return (
    <div class={dusk ? "app dusk-app" : "app"}>
      <header class="topbar">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true" />
          <span class="brand-ja">{t("日大理工 履修アシスタント")}</span>
          <span class="eyebrow" aria-hidden="true">CST · NIHON UNIV.</span>
        </div>
        <div class="titlerow">
          <h1 class="title">{t(schedulePage ? "時間割" : duskPage === "quests" ? "任務" : "成績と GPA")}</h1>
          <div class="title-tools">
            {dusk ? <button class="dusk-plan" aria-haspopup="dialog" onClick={() => push({ kind: "plan" })}>
              {index?.year ?? "—"} {tv(view)} · {t("{n}年", { n: viewGrade })}<ChevronRight size={12} aria-hidden="true" />
            </button> : <span class="term num">
              {index?.year ?? "—"}<span class="title-term"> · {tv(view)}</span>
            </span>}
            <button class="icon-btn sm title-menu" aria-label={t("その他")} onClick={() => push({ kind: "menu" })}>
              <MoreHorizontal size={18} />
            </button>
          </div>
        </div>
        <div class="selects">
          <button class="chip-btn" onClick={() => push({ kind: "profile" })} aria-label={t("在籍学年：{n}年（変更）", { n: profile?.grade ?? "-" })}>
            <small>{t("在籍")}</small>
            <b>{t("{n}年", { n: profile?.grade ?? "-" })}</b>
            <ChevronRight size={12} class="chev" />
          </button>
          <Seg {...termPicker} />
          <span class="sel-gap" />
          <button class="icon-btn sm" aria-label={t("その他")} onClick={() => push({ kind: "menu" })}>
            <MoreHorizontal size={18} />
          </button>
        </div>
      </header>

      {dusk && <DuskHome
        courses={termCourses}
        times={times}
        marks={st.marks}
        activePlan={viewGrade === nowGrade}
        mode={duskMode}
        page={duskPage}
        edit={duskEdit}
        onMode={setDuskMode}
        onMap={(trip) => push({ kind: "campus", trip: trip ?? undefined, fromDock: true })}
        onCourse={(lesson, day) => push({ kind: "detail", id: lesson.course.id, focus: { day, period: lesson.firstPeriod } })}
        onPage={(page) => { close(); setDuskPage(page); window.scrollTo(0, 0); }}
      />}
      {dusk && duskPage !== "schedule" && <section class="dusk-page">{renderPanel({ kind: duskPage })}</section>}

      {schedulePage && <>
      {!dusk && <div class="years-row">
        <button class="chip-btn plan-chip" aria-haspopup="dialog" onClick={() => push({ kind: "plan" })}>
          <b>{t("{n}年", { n: viewGrade })} · {tv(view)}</b>
          <ChevronRight size={12} class="chev" />
        </button>
        <Seg
          {...yearPicker}
          size="xs"
          onChange={(g) => {
            yearPicker.onChange(g);
            close();
          }}
        />
        <GpaStrip pred={pred} gem={genshin} onOpen={() => push({ kind: "goal" })} />
      </div>}
      {viewGrade > nowGrade && (
        <p class="plan-note">
          {t("{g}年の計画は {y} 年度の開講表で組んでいます。実際の年度には曜日・時限・担当が変わることがあります。単位は卒業要件の集計に入ります。", { g: viewGrade, y: index?.year ?? "" })}
        </p>
      )}

      {showGrid && dept && (!satUsed || hasHiddenPeriods) && (
        <div class="schedule-controls">
          {hasHiddenPeriods && <button type="button" aria-expanded={showAllPeriods} onClick={() => setShowAllPeriods((show) => !show)}>
            {t(showAllPeriods ? "{range} 限をたたむ" : "{range} 限を表示", { range: hiddenRange })}
          </button>}
          {!satUsed && <button type="button" onClick={() => setSt((s) => ({ ...s, showSat: !s.showSat }))}>
            {st.showSat ? t("土曜日をたたむ") : t("土曜日も表示")}
          </button>}
        </div>
      )}

      {!dusk && reminders}

      <div class="deco-scope" aria-hidden="true">
        <div class="readout num">
          <span>CH1 {t("{n}単位", { n: termCredits })}</span>
          <span>CH2 {t("{n}科目", { n: selected.filter((c) => inTerm(c, view)).length })}</span>
          <span>{times[1]?.[0]}–{times[maxPeriod]?.[1] ?? times[6][1]}</span>
          <span class={termConflicts.length ? "warn" : ""}>{termConflicts.length ? `TRIG ×${groupConflicts(termConflicts).length}` : "TRIG OK"}</span>
        </div>
      </div>

      {showGrid && dept && <ScopeTrace days={days} cells={cells} />}
      {showGrid && (dept ? (
        <Grid
          days={days}
          periods={visiblePeriods}
          times={times}
          onPeriod={() => setStack([{ kind: "times" }])}
          cells={cells}
          offered={offered}
          category={category}
          isRequired={isRequired}
          focusOf={focusFor}
          alertsOf={alertsOf}
          targetOf={targetOf}
          questOf={(c) => questMap.get(c.id) ?? null}
          genshin={genshin}
          target={top?.kind === "slot" && !(cells.get(cellKey(top.day, top.period)) ?? []).length ? top : null}
          moved={toast?.moved ?? null}
          onCell={(d, p) => {
            const here = cells.get(cellKey(d, p)) ?? [];
            // 選んだ科目が 1 つあるマスは、その科目の「今回」の内容と評価を開く（他の科目はそこから見られる）
            setStack([here.length > 1 ? { kind: "resolve", day: d, period: p } : here.length === 1 ? { kind: "detail", id: here[0].id, focus: { day: d, period: p } } : { kind: "slot", day: d, period: p }]);
          }}
        />
      ) : (
        <GridSkeleton days={days} periods={visiblePeriods} />
      ))}

      {floating.length > 0 && (
        <div class="floating">
          <span class="floating-h">{t("時間外・オンデマンド")}</span>
          {floating.map((c) => (
            <button key={c.id} class="floating-chip" onClick={() => push({ kind: "detail", id: c.id })}>
              {c.name}
              <small>{tv(c.onlineMethod ?? (c.classFormat === "オンライン" ? "オンライン" : "時間割外"))} · {t("{n}単位", { n: c.credits })}</small>
            </button>
          ))}
        </div>
      )}

      {dusk && reminders}

      {groupConflicts(termConflicts).map((g) => (
        <div key={g.key} class="note" role="status">
          <span class="note-dot" aria-hidden="true" />
          <span>
            {t("{day}曜 {p}限：", { day: dayName(g.day), p: g.periods.join("・") })}
            {g.courses.map((c, i) => (
              <>
                {i > 0 && t("と")}
                <b>{c.name}</b>
              </>
            ))}
            {t("が重複")}
          </span>
          <button class="note-act" onClick={() => setStack([{ kind: "resolve", day: g.day, period: g.periods[0] }])}>
            {t("解決する")}
          </button>
        </div>
      ))}

      {failedOpen.map((r) => (
        <div key={r.name} class="note fail" role="status">
          <span class="note-dot" aria-hidden="true" />
          <span>
            {t("必修の")}<b>{r.name}</b>{t("が不合格（{g}）· 再履修が必要", { g: st.grades[gradeKey(r.name)]?.grade ?? "" })}
          </span>
          <button class="note-act" onClick={() => setStack([{ kind: "search", q: r.name }])}>
            {t("クラスを探す")}
          </button>
        </div>
      ))}

      {dept && (
        <button class="bulk-btn cat-btn" onClick={() => setStack([{ kind: "catalog" }])}>
          <span class="bulk-plus" aria-hidden="true">
            <LayoutList size={16} />
          </span>
          <span>
            <b>
              {t("{g}年・{term}に取れる科目の一覧", { g: viewGrade, term: tv(view) })}
            </b>
            <small>{t("必修・選択必修・教養などの区分別 · 曜日時限とキャンパス付き")}</small>
          </span>
        </button>
      )}

      {dept && reqPlan && reqPlan.add.length > 0 && (
        <button class="bulk-btn" onClick={addRequired}>
          <span class="bulk-plus" aria-hidden="true">
            ＋
          </span>
          <span>
            <b>{t("{g}年の必修をまとめて追加", { g: viewGrade })}</b>
            <small>
              {t("{n}科目", { n: reqPlan.add.length })} · {t("学部要覧の授業科目配置表より")}{retake.size ? t("（再履修 {n}科目を含む）", { n: [...retake].filter((k) => reqPlan.add.some((c) => gradeKey(c.name) === k)).length }) : ""}
            </small>
          </span>
        </button>
      )}

      {showGrid && dept && selected.length === 0 && <p class="muted" style={{ textAlign: "center", marginTop: 20 }}>{t("マスをタップすると、その時間に開講される科目が表示されます。")}</p>}

      <footer class="foot">
        {t("非公式ツールです。実際の履修登録は大学のシステムで行ってください。データ出典：")}
        <a href="https://www.kyoumu.cst.nihon-u.ac.jp/syllabus/page/" target="_blank" rel="noopener noreferrer">
          {t("日本大学理工学部 シラバス")}
        </a>
        {t("（{d} 取得）", { d: index ? new Date(index.generatedAt).toLocaleDateString(locale()) : "—" })}
      </footer>

      {/* アートテーマ用の装飾（設計図の表題欄 / オシロの測定値表示）。シンプルなテーマでは非表示 */}
      <div class="deco-title" aria-hidden="true">
        <div class="tb-cell tb-wide">
          <span>TITLE</span>
          <b>{deptName || "—"} {t("時間割")}</b>
        </div>
        <div class="tb-cell">
          <span>DWG NO.</span>
          <b class="num">CST-{index?.year ?? ""}-{profile?.dept ?? ""}{view === "前期" ? "A" : "B"}</b>
        </div>
        <div class="tb-cell">
          <span>GRADE</span>
          <b class="num">{viewGrade}</b>
        </div>
        <div class="tb-cell">
          <span>LOAD</span>
          <b class="num">{termCredits} cr</b>
        </div>
        <div class="tb-cell">
          <span>SCALE</span>
          <b class="num">1 : 1</b>
        </div>
      </div>
      {!dusk && <CreditBar planned={plannedYear} earned={earnedTotal} total={req?.totalCredits ?? null} onOpen={() => push({ kind: "credits" })} />}
      </>}

      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const f = (e.target as HTMLInputElement).files?.[0];
          if (!f) return;
          try {
            const s = sanitize(JSON.parse(await f.text()));
            setSt(() => s);
            say(t("{n}科目を読み込みました", { n: s.selected.length }));
            close();
          } catch {
            say(t("JSONファイルを読み込めませんでした"));
          }
          (e.target as HTMLInputElement).value = "";
        }}
      />

      {genshin && gp.corner && charas.length > 0 && <CornerCharas charas={charas} pos={gp.pos} onPos={(p) => setGp({ ...gp, pos: p })} />}
      {wishCourse && (
        <WishIntro
          name={wishCourse.name}
          sub={[t("{p}限", { p: Math.min(...wishCourse.slots.filter((x) => x.day === tokyoWeekday()).map((x) => x.period)) }), wishCourse.room ?? "", isRequired(wishCourse) ? t("必修") : ""].filter(Boolean).join(" · ")}
          onDone={() => setGp({ ...gp, wishSeen: today })}
        />
      )}

      <Sheet open={!!top} onClose={close} onBack={stack.length > 1 ? pop : undefined} {...sheetProps()}>
        {renderPanel(top)}
      </Sheet>

      <div class={`toast ${toast ? "show" : ""} ${toast?.undo ? "has-act" : ""}`} role="status" aria-live="polite">
        {toast?.undo && <span class="toast-mark" aria-hidden="true" />}
        <span>{toast?.msg}</span>
        {toast?.undo && (
          <button
            class="toast-act"
            onClick={() => {
              toast.undo!();
              setToast(null);
            }}
          >
            {t("元に戻す")}
          </button>
        )}
      </div>
    </div>
  );

  function addRequired() {
    if (!reqPlan || !reqPlan.add.length) return;
    const before = st.selected;
    const ids = reqPlan.add.map((c) => c.id);
    setSt((s) => ({ ...s, selected: [...new Set([...s.selected, ...ids])], dataYear: index?.year ?? s.dataYear }));
    const rest = [reqPlan.clashing.length ? t("重複のため未追加 {n}", { n: reqPlan.clashing.length }) : "", reqPlan.missing.length ? t("開講なし {n}", { n: reqPlan.missing.length }) : ""].filter(Boolean).join("・");
    say(t("必修 {n} 科目を追加しました", { n: ids.length }) + (rest ? `（${rest}）` : ""), { undo: () => setSt((s) => ({ ...s, selected: before })) });
  }

  /** 自分で追加する科目を作る（同じ名前・学期・時間のものがあれば使い回す） */
  function makeCustoms(extra: Omit<CustomCourse, "id">[]): { ids: string[]; made: CustomCourse[] } {
    const made: CustomCourse[] = [];
    const ids: string[] = [];
    for (const e of extra) {
      const old = st.custom.find((c) => c.name === e.name && c.term === e.term && JSON.stringify(c.slots) === JSON.stringify(e.slots));
      if (old) ids.push(old.id);
      else {
        const c = { ...e, id: newCustomId() };
        made.push(c);
        ids.push(c.id);
      }
    }
    return { ids, made };
  }

  function applyImport(ids: string[], extra: Omit<CustomCourse, "id">[], mode: "replace" | "append") {
    const before = st;
    const my = makeCustoms(extra);
    const all = [...ids, ...my.ids];
    const next = mode === "replace" ? all : [...new Set([...st.selected, ...all])];
    setSt((s) => ({ ...s, custom: [...s.custom, ...my.made].slice(-60), selected: next, dataYear: index?.year ?? s.dataYear }));
    close();
    const added = next.filter((id) => !before.selected.includes(id)).length;
    const mine = extra.length ? t("（自分で追加 {n}）", { n: extra.length }) : "";
    say((mode === "replace" ? t("確認表の {n} 科目で時間割を置き換えました", { n: all.length }) : t("{n} 科目を追加しました", { n: added })) + mine, { undo: () => setSt(() => before) });
  }

  function applyShot(ids: string[], extra: Omit<CustomCourse, "id">[], g: number, term: "前期" | "後期", mode: "replace" | "append") {
    const before = st;
    // 照合できなかったマスは「自分で追加した科目」として作る
    const { ids: myIds, made } = makeCustoms(extra);
    const all = [...ids, ...myIds];
    setSt((s) => {
      const n = switchPlan(s, g);
      // 置き換えはその学年・その学期の科目だけ（通年や反対の学期は残す）
      const termOf = (id: string) => byId.get(id)?.term ?? s.custom.find((c) => c.id === id)?.term;
      const keep = mode === "replace" ? n.selected.filter((id) => termOf(id) !== term) : n.selected;
      return { ...n, custom: [...n.custom, ...made].slice(-60), selected: [...new Set([...keep, ...all])], view: term, dataYear: index?.year ?? n.dataYear };
    });
    close();
    say(t("{g}年の{term}に {n} 科目を取り込みました", { g, term: tv(term), n: all.length }) + (extra.length ? t("（自分で追加 {n}）", { n: extra.length }) : ""), { undo: () => setSt(() => before) });
  }

  function applyResolve(o: ResolveOption) {
    if (o.kind === "move") {
      moveCourse(o.from, o.to);
    } else {
      const before = st.selected;
      const undo = () => setSt((s) => ({ ...s, selected: before }));
      setSt((s) => ({ ...s, selected: s.selected.filter((id) => id !== o.drop.id) }));
      say(t("{name}を外しました", { name: o.drop.name }), { undo });
    }
    close();
  }

  function exportIcs() {
    if (!selected.length) {
      say(t("先に科目を追加してください"));
      return;
    }
    const r = buildIcs(selected, new Date(), times);
    download(`cst-timetable-${index?.year ?? ""}.ics`, r.text, "text/calendar;charset=utf-8");
    say(t("{n}件の授業を書き出しました", { n: r.events }) + (r.skippedCancelled ? t("（休講{n}件を除外）", { n: r.skippedCancelled }) : ""));
  }

  function sheetProps(): { title: any; sub?: any; eyebrow?: string } {
    if (!top) return { title: "" };
    switch (top.kind) {
      case "slot": {
        const n = coursesAt(allCourses, top.day, top.period, view).filter((c) => ["yes", "maybe"].includes(statusOf(c))).length;
        return { eyebrow: `SLOT ${EN_DAY[top.day - 1]}-${top.period} · ${times[top.period]?.[0]}–${times[top.period]?.[1]}`, title: t("{day}曜 {p}限", { day: dayName(top.day), p: top.period }), sub: t("この時限の開講科目 {n}件 · {term}", { n, term: tv(view) }) };
      }
      case "resolve":
        return { eyebrow: `CONFLICT ${EN_DAY[top.day - 1]}-${top.period} · ${times[top.period]?.[0]}–${times[top.period]?.[1]}`, title: t("{day}曜 {p}限が重複しています", { day: dayName(top.day), p: top.period }) };
      case "detail": {
        const c = byId.get(top.id);
        if (c && isCustomId(c.id)) return { eyebrow: "MY COURSE", title: c.name, sub: `${t("自分で追加")} · ${tv(c.term)} · ${t("{n}単位", { n: c.credits })}` };
        return { eyebrow: c?.code ? `COURSE ${c.code}` : undefined, title: c?.name, sub: c?.subtitle || (c ? `${tv(c.term)} · ${t("{n}単位", { n: c.credits })}` : undefined) };
      }
      case "credits":
        return { eyebrow: "CREDITS", title: t("単位と卒業要件"), sub: `${deptName} · ${t("{y}年度入学", { y: profile?.entryYear ?? "" })}` };
      case "menu":
        return { title: t("その他") };
      case "campus":
        return { title: t("船橋キャンパスマップ") };
      case "grades":
        return { eyebrow: "GRADES · GPA", title: t("成績と GPA"), sub: t("修得した科目に評価を付けると、GPA と単位を計算します") };
      case "install":
        return { eyebrow: "INSTALL", title: t("ホーム画面に追加"), sub: t("アプリのようにアイコンからすぐ開けます") };
      case "catalog":
        return { title: t("今学期の科目一覧"), sub: t("取れる科目 {n}件", { n: new Set(catalogCourses.map((c) => normName(c.name))).size }) };
      case "shot":
        return { eyebrow: "IMPORT", title: t("画面写真から取り込む"), sub: t("他の時間割アプリのスクリーンショットを読み取って、学年ごとの計画に並べます") };
      case "import":
        return { eyebrow: "IMPORT", title: t("履修届確認表から取り込む"), sub: top.codes ? t("ブックマークレットで読み取った時間割CD") : t("学校の確認表を貼り付けると、登録済みの科目を時間割に並べます") };
      case "search":
        return { eyebrow: "SEARCH", title: t("科目を探す"), sub: t("全学年・全時限から（再履修のクラス探しなど）") };
      case "plan":
        return { title: t("時間割の設定") };
      case "profile":
        return { title: t("学科・学年") };
      case "times":
        return { title: t("授業時間"), sub: t("時限ごとの開始・終了") };
      case "theme":
        return { title: t("テーマ") };
      case "goal":
        return { eyebrow: "TARGET · GPA", title: t("目標評価と予測 GPA"), sub: t("科目ごとに S・A・B・C を決めると、予測 GPA が出ます") };
      case "lang":
        return { title: "言語 · 语言", sub: t("科目名・シラバスの本文は日本語のままです") };
      case "quests":
        return { eyebrow: "QUESTS", title: t("任務"), sub: t("試験・重要なお知らせ・オンライン・課題") };
      case "quest": {
        const it = canvas.items.find((i) => i.id === top.id);
        return { eyebrow: `CANVAS · ${t(QUEST_LABEL[it?.kind ?? "commission"])}`, title: it?.title ?? t("任務"), sub: it?.course };
      }
    }
  }

  function renderPanel(top: Panel | undefined) {
    if (!top) return null;
    switch (top.kind) {
      case "slot":
        return (
          <SlotPicker
            offered={coursesAt(allCourses, top.day, top.period, view).filter((c) => statusOf(c) !== "no" || st.selected.includes(c.id))}
            statusOf={statusOf}
            selected={selected}
            grade={viewGrade}
            reqOf={reqOf}
            category={category}
            groupOf={groupOf}
            isRetake={isRetake}
            passedGrade={(c) => (gs.passed.has(gradeKey(c.name)) ? st.grades[gradeKey(c.name)]?.grade ?? null : null)}
            onToggle={(c) => {
              const adding = !st.selected.includes(c.id);
              toggle(c);
              if (adding) close();
            }}
            onOpen={(c) => push({ kind: "detail", id: c.id })}
          />
        );
      case "resolve": {
        const cs = cells.get(cellKey(top.day, top.period)) ?? [];
        if (cs.length < 2) return <p class="muted">{t("重複は解消されています。")}</p>;
        const [a, b] = cs;
        const altOf = (x: Course) => alternativesFor(x, allCourses, selected, view, canTake)[0] ?? null;
        return (
          <ConflictResolve
            key={`${a.id}|${b.id}`}
            a={a}
            b={b}
            options={resolveOptions(a, b, allCourses, selected, view, canTake, isRequired)}
            planned={plannedYear}
            category={category}
            isRequired={isRequired}
            altOf={altOf}
            onApply={applyResolve}
          />
        );
      }
      case "detail": {
        const c = byId.get(top.id);
        if (!c) return null;
        const my = st.custom.find((x) => x.id === c.id);
        if (my)
          return (
            <CustomDetail
              c={my}
              on={st.selected.includes(c.id)}
              onToggle={() => toggle(c)}
              onChange={(n) => setSt((s) => ({ ...s, custom: s.custom.map((x) => (x.id === n.id ? n : x)) }))}
              onDelete={() => {
                const before = st;
                const drop = (ids: string[]) => ids.filter((id) => id !== c.id);
                setSt((s) => ({ ...s, custom: s.custom.filter((x) => x.id !== c.id), selected: drop(s.selected), plans: Object.fromEntries(Object.entries(s.plans).map(([k, v]) => [k, drop(v)])) }));
                close();
                say(t("{name}を消しました", { name: c.name }), { undo: () => setSt(() => before) });
              }}
            />
          );
        const fc = top.focus;
        const hall = funabashiBuilding(c.campus, roomOf(c));
        const ch = genshin ? charaFor(gradeKey(c.name), charas, gp) : null;
        const chara = ch
          ? {
              src: ch.data,
              onNext: () => {
                const i = charas.findIndex((x) => x.id === ch.id);
                setGp({ ...gp, chara: { ...gp.chara, [gradeKey(c.name)]: charas[(i + 1) % charas.length].id } });
              },
            }
          : null;
        return <CourseDetail chara={chara} goal={targetOf(c)} onGoal={(g) => setTarget(c, g)} emph={emphOf(c)} onEmph={(e) => setEmph(c, e)} rotation={st.rotation} onRotation={(v) => setSt((x) => ({ ...x, rotation: { ...x.rotation, [c.id]: v } }))} focus={!!fc && viewGrade === nowGrade} onOthers={fc ? () => push({ kind: "slot", day: fc.day, period: fc.period }) : undefined} c={c} status={statusOf(c)} on={st.selected.includes(c.id)} req={reqOf(c)} clash={clashesWith(c, selected)} onToggle={toggle} onCampusMap={hall ? () => push({ kind: "campus", destination: hall, place: funabashiPlace(c.campus, roomOf(c)) ?? undefined }) : undefined} marks={st.marks} onMark={(s, what) => setSt((x) => ({ ...x, marks: toggleMark(x.marks, c, s, what) }))} onNote={(s, t) => setSt((x) => ({ ...x, marks: setNote(x.marks, c, s, t) }))} />;
      }
      case "campus": {
        const key = top.trip?.key ?? "";
        const initial = top.trip ?? (top.fromDock && duskEdit?.key === key ? duskEdit.plan : top.place ? { from: null, to: top.place } : undefined);
        return <CampusMap key={`${key}:${top.destination ?? 0}`} destination={top.destination} initial={initial} dusk={dusk} trip={top.trip} onPlanChange={top.fromDock ? (plan) => setDuskEdit({ key, plan }) : undefined} />;
      }
      case "credits":
        return (
          <Credits
            req={req}
            selected={plannedAll}
            earned={st.earned}
            earnedAll={earnedAll}
            passed={gs.passed}
            summary={gs}
            onGrades={() => push({ kind: "grades" })}
            onEarned={(id, v) => setSt((s) => ({ ...s, earned: { ...s.earned, [id]: v } }))}
            deptName={deptName}
            entryYear={profile?.entryYear ?? 0}
          />
        );
      case "grades":
        return (
          <>
          {dusk && <div class="dusk-grade-links">
            <button class="btn ghost" onClick={() => push({ kind: "goal" })}>{t("目標評価と予測 GPA")}</button>
            <button class="btn ghost" onClick={() => push({ kind: "credits" })}>{t("単位と卒業要件")}</button>
          </div>}
          <GradesPanel
            req={req}
            grades={st.grades}
            summary={gs}
            grade={profile?.grade ?? 1}
            allCourses={allCourses}
            onSet={(k, e) =>
              setSt((s) => {
                const g = { ...s.grades };
                if (e) g[k] = e;
                else delete g[k];
                return { ...s, grades: g };
              })
            }
            onRetake={(name) => push({ kind: "search", q: name })}
            onClear={() => {
              const before = st.grades;
              setSt((s) => ({ ...s, grades: {} }));
              say(t("成績を消しました"), { undo: () => setSt((s) => ({ ...s, grades: before })) });
            }}
          />
          </>
        );
      case "install":
        return <InstallPanel ios={install.ios} />;
      case "catalog":
        return (
          <CatalogPanel
            courses={catalogCourses}
            req={req}
            reqOf={reqOf}
            selected={selected}
            cells={cells}
            times={times}
            view={view}
            isPassed={(c) => gs.passed.has(gradeKey(c.name))}
            onToggle={pickCatalogSection}
            onMove={moveCourse}
            onOpen={(c) => push({ kind: "detail", id: c.id })}
            homeCampus={homeCampus}
            targetOf={targetOf}
            onTarget={setTarget}
          />
        );
      case "shot":
        return (
          <ShotImportPanel
            all={allCourses}
            starts={Object.fromEntries(Object.entries(times).map(([p, t]) => [p, t[0]]))}
            viewGrade={viewGrade}
            view={view}
            dataYear={index?.year ?? null}
            nowGrade={profile?.grade ?? null}
            onApply={applyShot}
          />
        );
      case "import":
        return (
          <ImportPanel
            initialCodes={top.codes}
            all={allCourses}
            byId={byId}
            past={viewGrade < nowGrade}
            selectedIds={new Set(st.selected)}
            siteUrl={location.origin + location.pathname}
            onApply={applyImport}
            onCopied={(m) => say(m)}
          />
        );
      case "search":
        return (
          <SearchPanel
            key={top.q}
            initial={top.q}
            all={allCourses}
            selectedIds={new Set(st.selected)}
            canShow={(c) => statusOf(c) !== "no" || st.selected.includes(c.id)}
            onOpen={(c) => push({ kind: "detail", id: c.id })}
          />
        );
      case "plan":
        return (
          <div class="plan-fields">
            <div class="field">
              <span>{termPicker.label}</span>
              <Seg {...termPicker} />
            </div>
            <div class="field">
              <span>{yearPicker.label}</span>
              <Seg {...yearPicker} />
            </div>
            {profileMenuItem}
          </div>
        );
      case "profile":
        return index ? (
          <Setup
            inline
            index={index}
            initial={profile}
            onDone={(p) => {
              setSt((s) =>
                p.dept !== s.profile?.dept
                  ? { ...s, profile: p, selected: [], plans: {}, planGrade: null }
                  : { ...switchPlan(s, p.grade), profile: p, planGrade: null },
              );
              close();
            }}
          />
        ) : null;
      case "times":
        return <PeriodEditor periods={maxPeriod} times={times} custom={st.periodTimes} onChange={(pt) => setSt((s) => ({ ...s, periodTimes: pt }))} />;
      case "theme":
        return (
          <ThemePicker
            value={st.theme}
            onChange={(t) => setSt((s) => ({ ...s, theme: t }))}
            hasPhoto={!!photo}
            onPhoto={async (f) => {
              if (!f) {
                savePhoto(null);
                setPhoto(null);
                return;
              }
              try {
                const url = await shrinkImage(f);
                if (!savePhoto(url)) say(t("写真が大きすぎて保存できませんでした（この表示中のみ反映）"));
                setPhoto(url);
              } catch {
                say(t("この画像は読み込めませんでした"));
              }
            }}
            dim={st.photoDim}
            onDim={(v) => setSt((s) => ({ ...s, photoDim: v }))}
            extra={
              st.theme === "genshin" ? (
                <GenshinTools
                  assets={assets}
                  prefs={gp}
                  onPrefs={setGp}
                  onAdd={async (kind, files) => {
                    let added = 0;
                    for (const f of files.slice(0, 30)) {
                      try {
                        const a = await addAsset(kind, await shrink(f, kind));
                        added++;
                        if (kind === "bg" && files.length === 1) setGp({ ...gp, bg: a.id });
                      } catch {
                        /* 読めない画像・容量オーバーは飛ばす */
                      }
                    }
                    setAssets(await allAssets(gp.hidden));
                    say(added ? t("{n}枚を追加しました", { n: added }) : t("この画像は読み込めませんでした"));
                  }}
                  onRemove={async (id) => {
                    const next = { ...gp, bg: gp.bg === id ? null : gp.bg };
                    if (isBuiltin(id)) next.hidden = [...gp.hidden, id];
                    else await removeAsset(id).catch(() => {});
                    setGp(next);
                    setAssets(await allAssets(next.hidden));
                  }}
                />
              ) : dusk ? <DuskBackgroundPicker value={st.duskBackground} onChange={(background) => setSt((s) => ({ ...s, duskBackground: background }))} /> : null
            }
          />
        );
      case "goal":
        return (
          <TargetsPanel
            courses={termCourses}
            isRequired={isRequired}
            targetOf={targetOf}
            onTarget={setTarget}
            gpa={pred}
            cumulative={cumulativeGpa(st.grades, termTargets)}
            past={{ gpa: gs.gpa, credits: gs.gpaCredits }}
            termLabel={`${t("{n}年", { n: viewGrade })} ${tv(view)}`}
            onOpen={(c) => push({ kind: "detail", id: c.id })}
          />
        );
      case "quest": {
        const it = canvas.items.find((i) => i.id === top.id);
        if (!it) return <p class="muted">{t("この任務は見つかりませんでした（同期で消えた可能性があります）。")}</p>;
        const q = quests.find((x) => x.canvasId === it.id) ?? null;
        return <QuestDetail item={it} quest={q} today={today} canvas={canvas} lore={genshin} onCourse={q?.course ? () => push({ kind: "detail", id: q.course!.id }) : undefined} />;
      }
      case "quests":
        return (
          <QuestPanel
            quests={quests}
            today={today}
            canvas={canvas}
            syncing={syncing}
            lore={genshin}
            onSync={() => syncCanvas()}
            onCanvas={(c) => {
              const next = { ...canvas, ...c, items: c.token ? canvas.items : [], error: null, syncedAt: c.token ? canvas.syncedAt : null };
              canvasGen.current++;
              clearDetailCache();
              syncingGen.current = -1;
              setSyncing(false);
              setCanvas(next);
              canvasRef.current = next;
              if (c.token) syncCanvas(next);
            }}
            onOpen={(q) => openQuest(q, (c) => push({ kind: "detail", id: c.id }), (id) => push({ kind: "quest", id }))}
          />
        );
      case "lang":
        return (
          <div class="list" style={{ marginTop: 0 }}>
            {LANGS.map((l) => (
              <div class="row" key={l.id}>
                <button class="row-main lang-row" aria-pressed={st.lang === l.id} onClick={() => (setSt((s) => ({ ...s, lang: l.id })), close())}>
                  <b>{l.label}</b>
                  {st.lang === l.id && <span class="tag on">✓</span>}
                </button>
              </div>
            ))}
          </div>
        );
      case "menu":
        return (
          <div class="list" style={{ marginTop: 0 }}>
            {profileMenuItem}
            {!install.installed && (
              <MenuItem
                icon={<Smartphone size={18} />}
                title={t("ホーム画面に追加")}
                sub={install.canPrompt ? t("ワンタップでアプリとしてインストール") : install.ios ? t("iPhone・iPad：共有ボタンから追加（手順を表示）") : t("アイコンからすぐ開けるようにする")}
                onClick={async () => {
                  if (install.canPrompt) {
                    close();
                    if (await install.prompt()) say(t("ホーム画面に追加しました"));
                  } else push({ kind: "install" });
                }}
              />
            )}
            <MenuItem
              icon={<Flag size={18} />}
              title={t("任務と Canvas 連携")}
              sub={canvas.token ? (canvas.syncedAt ? t("Canvas 連携中 · 任務 {n}件", { n: quests.filter((q) => !q.done).length }) : t("Canvas 連携中")) : t("試験・お知らせ・課題を締切順に。Canvas の課題も取り込めます")}
              onClick={() => push({ kind: "quests" })}
            />
            <MenuItem icon={<LayoutList size={18} />} title={t("今学期の科目一覧")} sub={t("区分別・曜日時限・キャンパス付き")} onClick={() => push({ kind: "catalog" })} />
            <MenuItem icon={<MapPin size={18} />} title={t("船橋キャンパスマップ")} sub={t("1〜14号館の間の徒歩ルート")} onClick={() => push({ kind: "campus" })} />
            <MenuItem icon={<ClipboardList size={18} />} title={t("履修届確認表から取り込む")} sub={t("学校で登録した科目を貼り付けて一括で時間割に")} onClick={() => push({ kind: "import", codes: null })} />
            <MenuItem icon={<ImagePlus size={18} />} title={t("他のアプリの時間割を写真から取り込む")} sub={t("スクリーンショットを端末の中で読み取り、学年を選んで並べる")} onClick={() => push({ kind: "shot" })} />
            <MenuItem icon={<Target size={18} />} title={t("目標評価と予測 GPA")} sub={pred.gpa != null ? t("予測 GPA {g} · 目標を決めた {n}/{m}科目", { g: pred.gpa.toFixed(2), n: pred.set, m: pred.total }) : t("科目ごとに S・A・B・C を決めると予測 GPA が出ます")} onClick={() => push({ kind: "goal" })} />
            <MenuItem icon={<Award size={18} />} title={t("成績と GPA")} sub={gs.gpa != null ? `GPA ${gs.gpa.toFixed(2)} · ${t("修得 {n} 単位", { n: gs.earned })}` : t("修得した科目に S〜E を付けて GPA を計算")} onClick={() => push({ kind: "grades" })} />
            <MenuItem icon={<Search size={18} />} title={t("科目を探す")} sub={t("全学年・全時限から（再履修など）")} onClick={() => push({ kind: "search", q: "" })} />
            <MenuItem icon={<Palette size={18} />} title={t("テーマ")} sub={t(THEME_LABEL[st.theme])} onClick={() => push({ kind: "theme" })} />
            <MenuItem icon={<Languages size={18} />} title="言語 · 语言" sub={LANGS.find((l) => l.id === st.lang)?.label ?? ""} onClick={() => push({ kind: "lang" })} />
            <MenuItem
              icon={<Clock size={18} />}
              title={t("授業時間を編集")}
              sub={Object.keys(st.periodTimes).length ? t("{n}つの時限を変更中", { n: Object.keys(st.periodTimes).length }) : t("標準：1限 9:00–10:40 …")}
              onClick={() => push({ kind: "times" })}
            />
            <MenuItem icon={<CalendarPlus size={18} />} title={t("カレンダーに書き出す (.ics)")} sub={t("各回の授業を予定として出力。休講日は除外し、オンライン回は件名に表示")} onClick={exportIcs} />
            <MenuItem
              icon={<Download size={18} />}
              title={t("選択内容を保存 (JSON)")}
              sub={t("別の端末へ移すときに使います")}
              onClick={() => download(`cst-timetable-${new Date().toISOString().slice(0, 10)}.json`, exportJson(st), "application/json")}
            />
            <MenuItem icon={<Upload size={18} />} title={t("JSON を読み込む")} sub={t("保存したファイルから復元します")} onClick={() => fileRef.current?.click()} />
            <MenuItem
              icon={<RotateCcw size={18} />}
              title={t("時間割をリセット")}
              sub={t("選択中の {n} 科目をすべて外します", { n: selected.length })}
              onClick={() => {
                if (!selected.length) return;
                setSt((s) => ({ ...s, selected: [] }));
                close();
                say(t("リセットしました"));
              }}
            />
            <p class="small faint" style={{ marginTop: 16 }}>
              {t("データはこの端末のブラウザ（localStorage）にのみ保存され、外部へ送信されません。非公式ツールです。実際の履修登録は大学のシステムで行ってください。")}
            </p>
          </div>
        );
    }
  }
}

const THEME_LABEL: Record<Theme, string> = {
  system: k("自動（端末の設定）"),
  light: k("方眼紙（ライト）"),
  dark: k("墨（ダーク）"),
  sepia: k("セピア（目にやさしい）"),
  blueprint: k("設計図"),
  scope: k("オシロスコープ"),
  photo: k("写真"),
  genshin: k("原神"),
  dusk: k("GTA 6 風"),
};
const THEME_COLOR: Record<string, string> = { light: "#f8f6f1", dark: "#151412", sepia: "#f3ecdc", blueprint: "#0d2b4e", scope: "#050d09", photo: "#0b0d12", genshin: "#9fd0f0", dusk: "#131420" };

/** Resolve the theme (following the OS for "system") and put it on <html data-theme>. */
function useTheme(theme: Theme, photo: string | null, dim: number, background: DuskBackground) {
  useEffect(() => {
    const st = document.documentElement.style;
    if (theme === "photo" && photo) st.setProperty("--photo", `url("${photo}")`);
    else st.removeProperty("--photo");
    st.setProperty("--photo-dim", String(dim));
  }, [theme, photo, dim]);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dusk") root.style.setProperty("--dusk-wallpaper", `url("${duskBackground(background).image}")`);
    else root.style.removeProperty("--dusk-wallpaper");
  }, [theme, background]);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const t = theme === "system" ? (mq.matches ? "dark" : "light") : theme;
      document.documentElement.dataset.theme = t;
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", THEME_COLOR[t]));
    };
    apply();
    if (theme !== "system") return;
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
}

/** 予測 GPA。目標を決めた科目から出す。タップで目標の一覧へ */
function GpaStrip({ pred, onOpen, gem }: { pred: ReturnType<typeof predictGpa>; onOpen: () => void; gem?: boolean }) {
  return (
    <button class={`gpa-chip ${pred.gpa != null ? "has" : ""}`} onClick={onOpen} aria-label={pred.gpa != null ? t("予測 GPA {g}（目標を決めた {n}/{m}科目）。目標の一覧を開く", { g: pred.gpa.toFixed(2), n: pred.set, m: pred.total }) : t("目標評価を決める")}>
      {pred.gpa != null ? (
        <>
          {gem && <Primogem size={15} />}
          <small>{t("予測 GPA")}</small>
          <b class="num">{pred.gpa.toFixed(2)}</b>
          <span class="gpa-sub num">
            {pred.set}/{pred.total}
          </span>
        </>
      ) : (
        <>
          <Target size={13} />
          <span>{t("目標を決める")}</span>
        </>
      )}
      <ChevronRight size={12} class="chev" />
    </button>
  );
}

function MenuItem({ icon, title, sub, onClick }: { icon: any; title: string; sub: string; onClick: () => void }) {
  return (
    <div class="row">
      <button class="row-main" style={{ display: "flex", gap: 12, alignItems: "center" }} onClick={onClick}>
        <span class="muted">{icon}</span>
        <span>
          <div class="row-title">{title}</div>
          <div class="row-sub">{sub}</div>
        </span>
      </button>
    </div>
  );
}

/** 同じ組み合わせで連続する重複を 1 件にまとめる（水 1・2 限 A と B → 1 件） */
function groupConflicts(cs: { day: number; period: number; courses: Course[] }[]) {
  const m = new Map<string, { key: string; day: number; periods: number[]; courses: Course[] }>();
  for (const c of cs) {
    const k = `${c.day}|${c.courses.map((x) => x.id).sort().join(",")}`;
    const g = m.get(k) ?? { key: k, day: c.day, periods: [], courses: c.courses };
    g.periods.push(c.period);
    m.set(k, g);
  }
  return [...m.values()].map((g) => ({ ...g, periods: g.periods.sort((a, b) => a - b) }));
}

type Toast = { msg: string; undo?: () => void; moved?: string };
const EN_DAY = ["MON", "TUE", "WED", "THU", "FRI", "SAT"];

function CreditBar({ planned, earned, total, onOpen }: { planned: number; earned: number; total: number | null; onOpen: () => void }) {
  const T = total ?? 0;
  const left = T ? Math.max(0, T - earned - planned) : 0;
  const pct = (v: number) => (T ? Math.min(100, (v / T) * 100) : 0);
  const e = pct(earned);
  const p = Math.min(100 - e, pct(planned));
  return (
    <footer class="creditbar">
      <button class="creditbar-in" onClick={onOpen} aria-label={t("単位と卒業要件を開く")} aria-describedby="credit-summary">
        <span class="cb-line" id="credit-summary">
          <span>{t("取得予定")} <b class="num is-plan">{planned}</b>{!T && ` ${t("単位")}`}</span>
          {!!T && <span>{t("卒業まで残り")} <b class="num">{left}</b> {t("単位")}</span>}
        </span>
        <span class="cb-more" aria-hidden="true">{t("詳細")}</span>
        {T > 0 && (
          <span class="credit-track" aria-hidden="true">
            <i class="credit-earned" style={{ width: `${e}%` }} />
            <i class="credit-planned" style={{ width: `${p}%` }} />
          </span>
        )}
      </button>
    </footer>
  );
}
