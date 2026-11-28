import type { ComponentChildren } from "preact";

export interface SegItem<T> {
  v: T;
  label: ComponentChildren;
  aria?: string;
  mark?: "now" | "past"; // 在籍の学年に点、過ぎた学年は薄く
}

/**
 * 選択肢が少ないときの切り替え。ドロップダウンを開かずに 1 タップで選べ、選択中の「つまみ」が滑って移る。
 * size="xs" は年の切り替えのように、ふだんあまり触らないものを一回り小さく出す。
 */
export function Seg<T extends string | number>({ items, value, onChange, label, size }: { items: SegItem<T>[]; value: T; onChange: (v: T) => void; label: string; size?: "xs" }) {
  const i = Math.max(0, items.findIndex((x) => x.v === value));
  return (
    <div class={`seg ${size === "xs" ? "xs" : ""}`} role="radiogroup" aria-label={label} style={{ "--n": items.length, "--i": i }}>
      <i class="seg-thumb" aria-hidden="true" />
      {items.map((x) => (
        <button key={String(x.v)} type="button" role="radio" aria-checked={x.v === value} aria-label={x.aria} class={`seg-b ${x.v === value ? "on" : ""} ${x.mark ?? ""}`} onClick={() => onChange(x.v)}>
          {x.label}
        </button>
      ))}
    </div>
  );
}
