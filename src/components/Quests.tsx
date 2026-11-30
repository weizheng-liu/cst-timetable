import { Bell, CalendarClock, Check, ChevronRight, ClipboardList, ExternalLink, KeyRound, RefreshCw, Video } from "lucide-preact";
import { useEffect, useState } from "preact/hooks";
import { ALERT_LABEL } from "../lib/alerts";
import { CanvasError, DEFAULT_PROXY, detailPath, fetchDetail, type CanvasConfig, type CanvasDetail, type CanvasItem } from "../lib/canvas";
import { sanitizeHtml } from "../lib/sanitize";
import { dateLabel, k, t, tv } from "../lib/i18n";
import { daysUntil, weekOf, type Quest, type QuestKind } from "../lib/quests";
import type { Course } from "../lib/types";

export const QUEST_LABEL: Record<QuestKind, string> = { exam: k("試験"), legend: k("重要"), world: k("オンライン"), commission: k("課題") };
/** 原神テーマでの呼び名 */
export const QUEST_LORE: Record<QuestKind, string> = { exam: k("魔神任務"), legend: k("伝説任務"), world: k("世界任務"), commission: k("依頼") };
const QUEST_ICON = { exam: CalendarClock, legend: Bell, world: Video, commission: ClipboardList };

export function QuestMark({ kind, size = 16, done, lore }: { kind: QuestKind; size?: number; done?: boolean; lore?: boolean }) {
  if (!lore) {
    const Icon = done ? Check : QUEST_ICON[kind];
    return <Icon class={`qmark qmark-symbol q-${kind} ${done ? "done" : ""}`} size={size} aria-hidden="true" />;
  }
  return (
    <svg class={`qmark q-${kind} ${done ? "done" : ""}`} width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 1.2 18.8 10 10 18.8 1.2 10Z" class="qm-out" />
      <path d="M10 4.2 15.8 10 10 15.8 4.2 10Z" class="qm-in" />
      {done ? <path d="M7 10.2l2 2 4-4.4" class="qm-ex" fill="none" /> : <path d="M10 6.6v4.6M10 13.2v.4" class="qm-ex" />}
    </svg>
  );
}

const sub = (q: Quest) => (q.alertKind ? tv(ALERT_LABEL[q.alertKind]) : t(QUEST_LABEL[q.kind]));
const titleOf = (q: Quest) => q.title || q.course?.name || sub(q);

function when(q: Quest, today: string) {
  const n = daysUntil(q.date, today);
  const rel = n <= 0 ? t("今日") : n === 1 ? t("明日") : t("あと {n} 日", { n });
  return { rel, urgent: n <= 2 };
}

function QuestRow({ q, today, onOpen, lore }: { q: Quest; today: string; onOpen: (q: Quest) => void; lore: boolean }) {
  const w = when(q, today);
  // シラバス由来（本文なし）は科目名を見出しに、種類だけを下に
  const name = q.title ? q.course?.name ?? q.courseLabel ?? "" : "";
  return (
    <li class={`quest q-${q.kind} ${q.done ? "is-done" : ""} ${w.urgent && !q.done ? "is-urgent" : ""}`}>
      <button class="quest-row" onClick={() => onOpen(q)}>
        <QuestMark kind={q.kind} done={q.done} lore={lore} />
        <span class="quest-main">
          <b>{titleOf(q)}</b>
          <small>
            {name && <span class="quest-course">{name}</span>}
            <span class="quest-kind">{sub(q)}</span>
            {q.source === "canvas" && <span class="quest-src">Canvas</span>}
          </small>
        </span>
        <span class="quest-when num">
          <b>{q.done ? t("完了") : w.rel}</b>
          <small>
            {dateLabel(q.date)}
            {q.time ? ` ${q.time}` : ""}
          </small>
        </span>
      </button>
    </li>
  );
}

export function QuestStrip({ quests, today, onAll, onOpen, syncing, lore }: { quests: Quest[]; today: string; onAll: () => void; onOpen: (q: Quest) => void; syncing?: boolean; lore: boolean }) {
  const week = quests.filter((q) => !q.done && weekOf(q.date, today) === 0);
  return (
    <section class="quest-strip" aria-label={t("今週の任務")}>
      <button type="button" class="quest-head" onClick={onAll}>
        <b>{t("今週の任務")}</b>
        {syncing ? <RefreshCw size={12} class="spin" aria-label={t("同期中")} /> : <ChevronRight size={12} aria-hidden="true" />}
      </button>
      {week.length ? (
        <ul class="quest-preview" tabIndex={0} aria-label={t("今週の任務")}>
          {week.map((q) => (
            <li key={q.key}>
              <button type="button" class="quest-preview-item" aria-label={[titleOf(q), sub(q), dateLabel(q.date), q.time].filter(Boolean).join(" · ")} onClick={() => onOpen(q)}>
                <QuestMark kind={q.kind} size={13} lore={lore} />
                <span class="quest-preview-copy">
                  <b>{titleOf(q)}</b>
                  <small><span>{sub(q)}</span> <time dateTime={q.date} class="num">{dateLabel(q.date)}{q.time ? ` ${q.time}` : ""}</time></small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : <span class="quest-preview-empty">{t(syncing ? "同期中" : "今週の未完了の任務はありません。")}</span>}
    </section>
  );
}

type QuestTab = QuestKind | "week" | "all";
const TABS: QuestTab[] = ["week", "all", "exam", "legend", "world", "commission"];

interface PanelProps {
  quests: Quest[];
  today: string;
  canvas: CanvasConfig;
  syncing: boolean;
  onSync: () => void;
  onCanvas: (c: Pick<CanvasConfig, "proxy" | "token">) => void;
  onOpen: (q: Quest) => void;
  lore: boolean; // 原神テーマなら任務の呼び名を添える
}

/** 任務の一覧（原神の任務ログ風）。種類のタブ、今週・来週・再来週に分ける。Canvas の連携もここで */
export function QuestPanel({ quests, today, canvas, syncing, onSync, onCanvas, onOpen, lore }: PanelProps) {
  const [tab, setTab] = useState<QuestTab>("week");
  const [edit, setEdit] = useState(!canvas.token);
  const matchesTab = (q: Quest, target: QuestTab) => target === "all" || (target === "week" ? weekOf(q.date, today) === 0 : q.kind === target);
  const shown = quests.filter((q) => matchesTab(q, tab));
  const open = shown.filter((q) => !q.done);
  const done = shown.filter((q) => q.done);
  const groups = [0, 1, 2].map((w) => ({ w, qs: open.filter((q) => weekOf(q.date, today) === w) })).filter((g) => g.qs.length);
  const WEEK = [k("今週"), k("来週"), k("再来週")];
  return (
    <>
      <div class="quest-tabs" role="tablist" aria-label={t("任務の種類")}>
        {TABS.map((x) => {
          const n = quests.filter((q) => !q.done && matchesTab(q, x)).length;
          const kind = x !== "all" && x !== "week" ? x : null;
          return (
            <button key={x} role="tab" aria-selected={tab === x} class={`quest-tab ${kind ? `q-${kind}` : ""}`} onClick={() => setTab(x)}>
              {kind && <QuestMark kind={kind} size={12} lore={lore} />}
              <span>{kind ? t(lore ? QUEST_LORE[kind] : QUEST_LABEL[kind]) : t(x === "week" ? "今週" : "すべて")}</span>
              <small class="num">{n}</small>
            </button>
          );
        })}
      </div>
      <p class="small faint quest-rule">{t("試験は 14 日前、課題は締切の 7 日前から表示します。")}</p>

      {groups.length === 0 && <p class="muted quest-empty">{t("この期間の任務はありません。")}</p>}
      {groups.map((g) => (
        <section key={g.w} class="quest-group">
          <div class="section-label">{t(WEEK[g.w])}</div>
          <ul class="quest-list">
            {g.qs.map((q) => (
              <QuestRow key={q.key} q={q} today={today} onOpen={onOpen} lore={lore} />
            ))}
          </ul>
        </section>
      ))}
      {done.length > 0 && (
        <section class="quest-group">
          <div class="section-label">{t("任務完了")}</div>
          <ul class="quest-list">
            {done.map((q) => (
              <QuestRow key={q.key} q={q} today={today} onOpen={onOpen} lore={lore} />
            ))}
          </ul>
        </section>
      )}

      <section class="canvas-box">
        <div class="section-label">{t("Canvas 連携")}</div>
        {canvas.token && !edit ? (
          <>
            <p class="small muted" style={{ margin: "0 0 8px" }}>
              {canvas.error
                ? t(CANVAS_ERR[canvas.error] ?? "同期できませんでした（{e}）", { e: canvas.error })
                : canvas.syncedAt
                  ? t("最終同期 {d} · {n}件", { d: new Date(canvas.syncedAt).toLocaleString(), n: canvas.items.length })
                  : t("まだ同期していません")}
            </p>
            <div class="canvas-acts">
              <button class="btn ghost" onClick={onSync} disabled={syncing}>
                <RefreshCw size={15} class={syncing ? "spin" : ""} />
                {syncing ? t("同期中") : t("今すぐ同期")}
              </button>
              <button class="btn ghost" onClick={() => setEdit(true)}>
                <KeyRound size={15} />
                {t("設定")}
              </button>
            </div>
          </>
        ) : (
          <CanvasForm canvas={canvas} onSave={(c) => (onCanvas(c), setEdit(false))} onCancel={canvas.token ? () => setEdit(false) : undefined} />
        )}
      </section>
    </>
  );
}

const CANVAS_ERR: Record<string, string> = {
  token: k("トークンが無効か期限切れです。Canvas で作り直して、もう一度設定してください。"),
  proxy: k("中継サーバーに断られました（URL か、許可するサイトの設定を確認）。"),
  network: k("通信できませんでした。電波のよい所でもう一度。"),
};

function CanvasForm({ canvas, onSave, onCancel }: { canvas: CanvasConfig; onSave: (c: Pick<CanvasConfig, "proxy" | "token">) => void; onCancel?: () => void }) {
  const [token, setToken] = useState(canvas.token);
  const [proxy, setProxy] = useState(canvas.proxy || DEFAULT_PROXY);
  const ok = token.trim().length > 10 && /^https:\/\//.test(proxy.trim());
  return (
    <form
      class="canvas-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onSave({ token: token.trim(), proxy: proxy.trim() });
      }}
    >
      <p class="small muted" style={{ margin: "0 0 10px" }}>
        {t("Canvas の「アカウント → 設定 → 新しいアクセストークン」で作ったトークンを貼り付けると、課題・小テスト・お知らせが任務に並びます。トークンはこの端末にだけ保存され、JSON 保存にも入りません。")}
        <a href="https://nu.instructure.com/profile/settings" target="_blank" rel="noopener noreferrer" class="canvas-link">
          {t("Canvas の設定を開く")}
          <ExternalLink size={12} />
        </a>
      </p>
      <label class="field">
        <span class="small">{t("アクセストークン")}</span>
        <input type="password" autoComplete="off" spellcheck={false} value={token} onInput={(e) => setToken((e.target as HTMLInputElement).value)} placeholder="xxxx~xxxxxxxx" />
      </label>
      <label class="field">
        <span class="small">{t("中継サーバー")}</span>
        <input type="url" autoComplete="off" spellcheck={false} value={proxy} onInput={(e) => setProxy((e.target as HTMLInputElement).value)} />
      </label>
      <div class="canvas-acts">
        {onCancel && (
          <button type="button" class="btn ghost" onClick={onCancel}>
            {t("キャンセル")}
          </button>
        )}
        <button type="submit" class="btn primary" disabled={!ok}>
          {t("保存して同期")}
        </button>
      </div>
      {canvas.token && (
        <button type="button" class="btn ghost block" style={{ marginTop: 8 }} onClick={() => onSave({ token: "", proxy })}>
          {t("連携を解除（トークンを消す）")}
        </button>
      )}
    </form>
  );
}

/** 任務をタップしたとき：Canvas の任務はその中身、シラバス・自分の目印は科目の詳細 */
export function openQuest(q: Quest, openCourse: (c: Course) => void, openCanvas: (id: string) => void) {
  if (q.canvasId) openCanvas(q.canvasId);
  else if (q.course) openCourse(q.course);
  else if (q.url) window.open(q.url, "_blank", "noopener");
}

const SUBMIT: Record<string, string> = {
  online_upload: k("ファイル提出"),
  online_text_entry: k("テキスト入力"),
  online_url: k("URL 提出"),
  online_quiz: k("Canvas の小テスト"),
  on_paper: k("紙で提出"),
  external_tool: k("外部ツール"),
  discussion_topic: k("ディスカッション"),
  media_recording: k("録音・録画"),
};

/** Canvas の任務 1 件の中身：締切・配点・提出方法と、課題の説明やお知らせの本文 */
export function QuestDetail({ item, quest, today, canvas, onCourse, lore }: { item: CanvasItem; quest: Quest | null; today: string; canvas: CanvasConfig; onCourse?: () => void; lore: boolean }) {
  const [d, setD] = useState<CanvasDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const can = !!canvas.token && !!detailPath(item);
  useEffect(() => {
    setD(null);
    setErr(null);
    if (!can) return;
    let live = true;
    fetchDetail(canvas, item).then(
      (x) => live && setD(x),
      (e) => live && setErr(e instanceof CanvasError ? e.code : "other"),
    );
    return () => {
      live = false;
    };
  }, [item.id, can]);
  const n = daysUntil(item.date, today);
  const rel = n < 0 ? t("{n} 日前", { n: -n }) : n === 0 ? t("今日") : n === 1 ? t("明日") : t("あと {n} 日", { n });
  const isPost = item.type === "announcement" || item.type === "discussion_topic";
  const html = d ? sanitizeHtml(d.html, "https://nu.instructure.com", t("画像")) : "";
  const points = d?.points ?? item.points ?? null;
  return (
    <>
      <div class={`qd-head q-${item.kind}`}>
        <QuestMark kind={item.kind} size={18} done={item.done} lore={lore} />
        <span class="qd-kind">{t(QUEST_LABEL[item.kind])}</span>
        <span class={`qd-state ${item.done ? "done" : n <= 2 ? "urgent" : ""}`}>{item.done ? t("完了") : isPost ? rel : t("締切 {r}", { r: rel })}</span>
      </div>
      <dl class="kv">
        <dt>{t("科目")}</dt>
        <dd>
          {quest?.course && onCourse ? (
            <button class="qd-course" onClick={onCourse}>
              {quest.course.name}
              <ChevronRight size={13} />
            </button>
          ) : (
            item.course || "—"
          )}
        </dd>
        <dt>{isPost ? t("日付") : t("締切")}</dt>
        <dd class="num">
          {dateLabel(item.date)}
          {item.time ? ` ${item.time}` : ""}
        </dd>
        {points != null && (
          <>
            <dt>{t("配点")}</dt>
            <dd class="num">{t("{n} 点", { n: points })}</dd>
          </>
        )}
        {d && d.submit.length > 0 && (
          <>
            <dt>{t("提出方法")}</dt>
            <dd>{d.submit.map((x) => (SUBMIT[x] ? t(SUBMIT[x]) : x)).join(" · ")}</dd>
          </>
        )}
        {d?.author && (
          <>
            <dt>{t("投稿者")}</dt>
            <dd>{d.author}</dd>
          </>
        )}
      </dl>

      <section class="qd-body">
        {!can ? (
          <p class="muted small">{t("この種類は中身を取得できません。Canvas で開いて確認してください。")}</p>
        ) : err ? (
          <p class="muted small">{err === "proxy" ? t("中継サーバーが古いため中身を読めません。Cloudflare で worker.js を最新版に置き換えて Deploy してください。") : t(CANVAS_ERR[err] ?? "内容を読み込めませんでした。")}</p>
        ) : !d ? (
          <div class="qd-loading" aria-busy="true">
            <div class="skeleton" />
            <div class="skeleton" />
            <div class="skeleton short" />
          </div>
        ) : html ? (
          <div class="qd-html" dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <p class="muted small">{t("説明は書かれていません。")}</p>
        )}
      </section>

      {item.url && (
        <a class="btn primary block" href={item.url} target="_blank" rel="noopener noreferrer" style={{ marginTop: 14 }}>
          <ExternalLink size={15} />
          {isPost ? t("Canvas で開く") : t("Canvas で開いて提出")}
        </a>
      )}
    </>
  );
}
