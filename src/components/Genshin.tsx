import { ImagePlus, Trash2, X } from "lucide-preact";
import { useEffect, useState } from "preact/hooks";
import type { Category } from "../lib/data";
import { k, t } from "../lib/i18n";
import type { Asset, GenshinPrefs } from "../lib/assets";

/**
 * 原神テーマの部品。公式のロゴ・立ち絵・フォントは使わず、元素の記号・原石・流れ星は自作の SVG。
 * 背景とキャラの絵は利用者が自分の端末から選ぶ（assets.ts）。
 */

/** 科目の区分 → 元素（凡例と同じ） */
export const ELEMENT_OF: Record<Category, Element> = { core: "geo", elective: "hydro", general: "dendro", lang: "anemo", lab: "electro" };
export type Element = "geo" | "hydro" | "dendro" | "anemo" | "electro" | "pyro" | "cryo";
export const ELEMENT_LABEL: Record<Element, string> = { geo: k("岩"), hydro: k("水"), dendro: k("草"), anemo: k("風"), electro: k("雷"), pyro: k("炎"), cryo: k("氷") };

const PATHS: Record<Element, any> = {
  geo: (
    <>
      <path d="M12 2.5l7.5 5.6v7.8L12 21.5l-7.5-5.6V8.1z" fill="#f2c14e" stroke="#fff6d8" />
      <path d="M12 7l3.6 2.7v4.6L12 17l-3.6-2.7V9.7z" fill="#fff6d8" opacity=".9" />
      <path d="M12 10l1.6 1.2v1.6L12 14l-1.6-1.2v-1.6z" fill="#c98a12" />
    </>
  ),
  hydro: (
    <>
      <circle cx="12" cy="12" r="10" fill="#3fa8ea" stroke="#dff2ff" />
      <path d="M12 5C9.2 9.1 7.8 11.5 7.8 13.6a4.2 4.2 0 008.4 0C16.2 11.5 14.8 9.1 12 5z" fill="#fff" />
    </>
  ),
  dendro: (
    <>
      <circle cx="12" cy="12" r="10" fill="#7fc241" stroke="#efffd9" />
      <path d="M6.8 17.2C6.8 10 10.6 6.4 17.4 6.4c0 7-3.8 10.8-10.6 10.8z" fill="#fff" />
      <path d="M6.8 17.2L13.6 10.4" stroke="#7fc241" stroke-width="1.4" />
    </>
  ),
  anemo: (
    <>
      <circle cx="12" cy="12" r="10" fill="#5ecfb0" stroke="#e1fff5" />
      <path d="M5.5 10.2c3.8-3.6 10.4-3.6 12.4 0-1.9-1.4-5.7-1.4-7.6.9M18.5 13.8c-3.8 3.6-10.4 3.6-12.4 0 1.9 1.4 5.7 1.4 7.6-.9" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" />
    </>
  ),
  electro: (
    <>
      <circle cx="12" cy="12" r="10" fill="#b77ee6" stroke="#f1e2ff" />
      <path d="M13.4 4L7.2 13h4.3L10.1 20l6.6-9.4h-4.4z" fill="#fff" />
    </>
  ),
  pyro: (
    <>
      <circle cx="12" cy="12" r="10" fill="#ef7a35" stroke="#ffe3cf" />
      <path d="M12 4.4c.8 2.9 4.3 4.8 4.3 8.6a4.3 4.3 0 01-8.6 0c0-1.7.8-2.9 1.7-3.6.1 1.5.8 2.5 1.6 2.5 0-3-.6-5.1 1-7.5z" fill="#fff" />
    </>
  ),
  cryo: (
    <>
      <circle cx="12" cy="12" r="10" fill="#8fd3e8" stroke="#effcff" />
      <path d="M12 5v14M5.9 8.5l12.2 7M18.1 8.5l-12.2 7" stroke="#fff" stroke-width="1.8" stroke-linecap="round" />
    </>
  ),
};

export function ElementIcon({ el, size = 16, class: cls = "" }: { el: Element; size?: number; class?: string }) {
  return (
    <svg class={`el-icon el-${el} ${cls}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {PATHS[el]}
    </svg>
  );
}

/** 2 つの区分が重なったときの「元素反応」の名前（重複の表示に添える） */
export function reactionOf(a: Category, b: Category): string {
  const x = ELEMENT_OF[a];
  const y = ELEMENT_OF[b];
  const has = (e: Element) => x === e || y === e;
  if (x === y) return k("元素共鳴");
  if (has("anemo")) return k("拡散");
  if (has("geo")) return k("結晶");
  if (has("hydro") && has("electro")) return k("感電");
  if (has("hydro") && has("dendro")) return k("開花");
  if (has("dendro") && has("electro")) return k("激化");
  return k("過負荷");
}

/** 原石（予測 GPA の横） */
export function Primogem({ size = 16 }: { size?: number }) {
  return (
    <svg class="primogem" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 1l3 7.5L23 12l-8 3.5L12 23l-3-7.5L1 12l8-3.5z" fill="#cfe9ff" stroke="#e8c56a" stroke-width="1" />
      <path d="M12 5l1.8 5L19 12l-5.2 2L12 19l-1.8-5L5 12l5.2-2z" fill="#7fb8f0" />
      <path d="M12 8l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" fill="#fff" />
    </svg>
  );
}

/** 今日 S を目標にした科目があるときの、1 日 1 回の「祈願」演出。タップか 4 秒で閉じる */
export function WishIntro({ name, sub, onDone }: { name: string; sub: string; onDone: () => void }) {
  useEffect(() => {
    const id = setTimeout(onDone, 4200);
    return () => clearTimeout(id);
  }, []);
  return (
    <div class="wish" role="dialog" aria-label={t("今日の S 目標：{name}", { name })} onClick={onDone}>
      <svg class="wish-sky" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="wtail" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="#fff3c4" stop-opacity="0" />
            <stop offset=".75" stop-color="#ffd36b" stop-opacity=".85" />
            <stop offset="1" stop-color="#fff" />
          </linearGradient>
          <radialGradient id="whead">
            <stop offset="0" stop-color="#fff" />
            <stop offset=".3" stop-color="#ffe08a" />
            <stop offset="1" stop-color="#ffb52e" stop-opacity="0" />
          </radialGradient>
        </defs>
        <g fill="#fff" opacity=".7">
          <circle cx="40" cy="90" r="1.2" />
          <circle cx="120" cy="50" r=".8" />
          <circle cx="200" cy="120" r="1.4" />
          <circle cx="300" cy="70" r="1" />
          <circle cx="380" cy="140" r="1.2" />
          <circle cx="70" cy="260" r=".8" />
          <circle cx="350" cy="300" r="1" />
        </g>
        <path class="wish-trail" d="M30 40 C140 150 210 260 250 410" stroke="url(#wtail)" stroke-width="10" fill="none" stroke-linecap="round" />
        <circle class="wish-head" cx="250" cy="410" r="30" fill="url(#whead)" />
      </svg>
      <div class="wish-card">
        <div class="wish-s">S</div>
        <div class="wish-name">{name}</div>
        <div class="wish-stars" aria-hidden="true">★★★★★</div>
        <div class="wish-sub">{sub}</div>
        <div class="wish-tap">{t("タップして続ける")}</div>
      </div>
      <button class="wish-skip" onClick={onDone}>
        {t("スキップ")} ▸▸
      </button>
    </div>
  );
}

/** 時間割の隅に座るキャラ（タップでこの表示中は隠す） */
export function CornerCharas({ charas }: { charas: Asset[] }) {
  const [hidden, setHidden] = useState<string[]>([]);
  const shown = charas.slice(0, 2).filter((c) => !hidden.includes(c.id));
  return (
    <>
      {shown.map((c, i) => (
        <button key={c.id} class={`corner-chara cc-${charas.indexOf(c)}`} aria-label={t("キャラを隠す")} onClick={() => setHidden((h) => [...h, c.id])}>
          <img src={c.data} alt="" draggable={false} />
        </button>
      ))}
    </>
  );
}

interface ToolsProps {
  assets: Asset[];
  prefs: GenshinPrefs;
  onPrefs: (p: GenshinPrefs) => void;
  onAdd: (kind: "bg" | "chara", files: File[]) => void;
  onRemove: (id: string) => void;
}

/** テーマ設定の中：背景を選ぶ・キャラを足す */
export function GenshinTools({ assets, prefs, onPrefs, onAdd, onRemove }: ToolsProps) {
  const bgs = assets.filter((a) => a.kind === "bg");
  const charas = assets.filter((a) => a.kind === "chara");
  const picker = (kind: "bg" | "chara", label: string) => (
    <label class="gs-add">
      <ImagePlus size={18} />
      <span>{label}</span>
      <input
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const fs = [...((e.target as HTMLInputElement).files ?? [])];
          if (fs.length) onAdd(kind, fs);
          (e.target as HTMLInputElement).value = "";
        }}
      />
    </label>
  );
  return (
    <div class="gs-tools">
      <div class="section-label">{t("背景を選ぶ")}</div>
      <div class="gs-bgs" role="radiogroup" aria-label={t("背景を選ぶ")}>
        <button role="radio" aria-checked={!prefs.bg} class={`gs-bg gs-bg-default ${!prefs.bg ? "on" : ""}`} onClick={() => onPrefs({ ...prefs, bg: null })}>
          <span>{t("既定の空")}</span>
        </button>
        {bgs.map((b) => (
          <div key={b.id} class={`gs-bg ${prefs.bg === b.id ? "on" : ""}`}>
            <button role="radio" aria-checked={prefs.bg === b.id} class="gs-bg-pick" style={{ backgroundImage: `url("${b.data}")` }} onClick={() => onPrefs({ ...prefs, bg: b.id })} aria-label={t("この背景にする")} />
            <button class="gs-del" aria-label={t("削除")} onClick={() => onRemove(b.id)}>
              <X size={12} />
            </button>
          </div>
        ))}
        {picker("bg", t("自分の画像"))}
      </div>

      <div class="section-label">{t("キャラクター")}</div>
      <div class="gs-charas">
        {charas.map((c) => (
          <div key={c.id} class="gs-chara">
            <img src={c.data} alt="" />
            <button class="gs-del" aria-label={t("削除")} onClick={() => onRemove(c.id)}>
              <Trash2 size={11} />
            </button>
          </div>
        ))}
        {picker("chara", t("追加"))}
      </div>
      <p class="small faint" style={{ margin: "8px 0 0" }}>
        {t("最初から入っている背景とキャラに加えて、自分の画像も足せます（透過 PNG がきれい）。キャラは科目ごとに自動で割り当て、科目の詳細でタップすると替えられます。自分で足した画像はこの端末にだけ保存されます。")}
      </p>
      {prefs.hidden.length > 0 && (
        <button class="btn ghost block" style={{ marginTop: 8 }} onClick={() => onPrefs({ ...prefs, hidden: [] })}>
          {t("隠した画像を元に戻す")}
        </button>
      )}

      <label class="gs-toggle">
        <input type="checkbox" checked={prefs.corner} onChange={(e) => onPrefs({ ...prefs, corner: (e.target as HTMLInputElement).checked })} />
        <span>{t("時間割の隅にキャラを出す")}</span>
      </label>
      <label class="gs-toggle">
        <input type="checkbox" checked={prefs.wish} onChange={(e) => onPrefs({ ...prefs, wish: (e.target as HTMLInputElement).checked })} />
        <span>{t("S 目標の科目がある日に祈願の演出（1 日 1 回）")}</span>
      </label>
    </div>
  );
}
