// 英語で書かれたシラバスの翻訳。
// 学校のデータ（科目名・教員名・日本語のシラバス）は訳さない。例外は「本文が英語」の授業（English Communication など）で、
// こちらは読む人が内容をつかめるよう、画面の言語に訳した文を原文の代わりに出し、「原文を見る」で戻せる。
// 訳は 1 文ずつ、原文の文字列のハッシュをキーにした辞書（syllabus-zh.ts）に入れ、必要なときだけ読み込む。
import type { Course } from "./types";

/** 空白のゆれを無くした文字列 */
export const normText = (s: string): string => s.replace(/\s+/g, " ").trim();

/** cyrb53：短くて衝突しにくい 53 ビットのハッシュ（16 進 14 桁以内） */
export function hashText(s: string): string {
  const x = normText(s);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < x.length; i++) {
    const c = x.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/** 画面に出る本文：到達目標・成績評価の原文と項目名・各回の内容・教科書名 */
export function displayedTexts(c: Course): string[] {
  const out = [c.objectives, c.evaluation.text, ...c.evaluation.parts.map((p) => p.label), ...c.sessions.map((s) => s.content), ...c.textbooks.map((b) => b.name)];
  return [...new Set(out.map(normText).filter(Boolean))];
}

const JA = /[぀-ヿ一-鿿]/g;
const LAT = /[A-Za-z]/g;

/** 本文が英語の授業か（日本語がほとんど無く、英字が多い） */
export function isEnglishCourse(c: Course): boolean {
  const body = displayedTexts(c).join("\n");
  const en = (body.match(LAT) ?? []).length;
  const ja = (body.match(JA) ?? []).length;
  return en > 800 && en > ja * 8;
}

export type Translator = (text: string) => string;

/** 訳の辞書から、文を引く関数をつくる。辞書にない文は原文のまま */
export function translator(dict: Record<string, string>): Translator {
  return (text) => dict[hashText(text)] ?? text;
}

/** 辞書にある文が 1 つでもあれば「訳せる授業」 */
export function hasTranslation(c: Course, dict: Record<string, string>): boolean {
  return displayedTexts(c).some((s) => hashText(s) in dict);
}
