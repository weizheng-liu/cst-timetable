/**
 * 原神テーマの背景・キャラ画像。利用者が自分で選んだ画像をこの端末の IndexedDB にだけ置く
 * （公式の絵はリポジトリに入れない）。どれを使うかの小さな設定は localStorage。
 */
export type AssetKind = "bg" | "chara";
export interface Asset {
  id: string;
  kind: AssetKind;
  data: string; // data URL
  addedAt: number;
}

const DB = "cst-timetable-assets";
const STORE = "img";

function db(): Promise<IDBDatabase> {
  return new Promise((ok, ng) => {
    if (typeof indexedDB === "undefined") return ng(new Error("no indexedDB"));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, ng) => {
    const r = f(d.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ng(r.error);
  });
}

export async function listAssets(): Promise<Asset[]> {
  try {
    const all = await tx<Asset[]>("readonly", (s) => s.getAll() as IDBRequest<Asset[]>);
    return all.sort((a, b) => a.addedAt - b.addedAt);
  } catch {
    return [];
  }
}

export async function addAsset(kind: AssetKind, data: string): Promise<Asset> {
  const a: Asset = { id: `${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, data, addedAt: Date.now() };
  await tx("readwrite", (s) => s.put(a));
  return a;
}

export async function removeAsset(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
}

/** 画像を縮小する。キャラは透過を残すため PNG、背景は JPEG */
export async function shrink(file: File, kind: AssetKind): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const max = kind === "bg" ? 1800 : 420;
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return kind === "bg" ? c.toDataURL("image/jpeg", 0.82) : c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 選んでいる背景・科目ごとのキャラ・祈願演出を見た日 */
export interface GenshinPrefs {
  bg: string | null; // null = 既定の空
  chara: Record<string, string>; // 科目名の正規化 → キャラ画像 id（なければ自動で割り当て）
  corner: boolean; // 時間割の隅にキャラを出す
  wish: boolean; // S の科目がある日に流れ星の演出
  wishSeen: string | null; // 最後に演出を見た日（YYYY-MM-DD）
}
const PREF_KEY = "cst-timetable:genshin";
export const defaultPrefs = (): GenshinPrefs => ({ bg: null, chara: {}, corner: true, wish: true, wishSeen: null });

export function loadPrefs(): GenshinPrefs {
  try {
    const x = JSON.parse(localStorage.getItem(PREF_KEY) || "null");
    const b = defaultPrefs();
    if (!x || typeof x !== "object") return b;
    const chara: Record<string, string> = {};
    if (x.chara && typeof x.chara === "object") for (const [k, v] of Object.entries(x.chara).slice(0, 300)) if (typeof v === "string" && k.length <= 80) chara[k] = v;
    return {
      bg: typeof x.bg === "string" ? x.bg : null,
      chara,
      corner: x.corner !== false,
      wish: x.wish !== false,
      wishSeen: typeof x.wishSeen === "string" ? x.wishSeen : null,
    };
  } catch {
    return defaultPrefs();
  }
}

export function savePrefs(p: GenshinPrefs) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {
    /* noop */
  }
}

/** 文字列から安定した番号（科目ごとのキャラの自動割り当て） */
export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** 科目に割り当てるキャラ：指定があればそれ、なければ名前から決まった 1 枚 */
export function charaFor(key: string, charas: Asset[], prefs: GenshinPrefs): Asset | null {
  if (!charas.length) return null;
  const pick = prefs.chara[key];
  return charas.find((c) => c.id === pick) ?? charas[hashOf(key) % charas.length];
}
