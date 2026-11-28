// 英語のシラバス（学科に関係なく 船橋キャンパスで開講される English Communication / 英語特殊講義）の、画面に出る文を取り出す。
// 使い方: node scripts/syllabus_strings.mjs [--missing]   … 訳のない文だけ出す
import fs from "node:fs";
import { hashText, isEnglishCourse, displayedTexts } from "../src/lib/syllabus-tr.ts";

const dir = "public/data/2026";
const idx = JSON.parse(fs.readFileSync(`${dir}/index.json`, "utf8"));
const files = ["dept-99.json", ...idx.departments.map((d) => `dept-${d.code}.json`)];
const seen = new Map();
for (const f of files) {
  for (const c of JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")).courses) {
    if (c.campus !== "船橋" || !isEnglishCourse(c)) continue;
    for (const s of displayedTexts(c)) seen.set(hashText(s), s);
  }
}
let have = {};
if (process.argv.includes("--missing")) {
  const m = await import("../src/lib/syllabus-zh.ts");
  have = m.SYLLABUS_ZH;
}
const out = [...seen].filter(([h]) => !(h in have)).map(([h, s]) => ({ h, s }));
console.log(JSON.stringify(out, null, 1));
console.error(`${out.length} strings, ${out.reduce((n, x) => n + x.s.length, 0)} chars`);
