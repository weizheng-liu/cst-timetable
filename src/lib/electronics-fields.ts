import { normName } from "./credits";
import { k } from "./i18n";

// 日本大学理工学部 令和8年度 学部要覧、印刷75頁「電子工学科 履修系統図」
// https://www.cst.nihon-u.ac.jp/about/education/pdf/0_3_1_r8.pdf#page=76
// Names use the syllabus spelling, so the same subject matches all of its sections.
const fields = [
  {
    label: k("電子工学の基礎領域"),
    courses: [
      "回路理論のための基礎数学", "回路理論Ⅰ", "回路理論Ⅱ", "電子回路Ⅰ", "電子回路Ⅱ",
      "電磁気学のための基礎数学", "電磁気学Ⅰ及び演習", "電磁気学Ⅱ及び演習",
    ],
  },
  {
    label: k("回路・計測系分野"),
    courses: [
      "過渡現象", "分布定数回路", "アナログ集積回路基礎", "アナログ集積回路", "集積回路工学",
      "回路合成", "エレクトロニクス工作", "ディジタル回路", "集積回路デザイン", "制御工学",
      "ロボット工学", "電気計測", "電子計測システム", "光・電子応用計測",
    ],
  },
  {
    label: k("物性・デバイス系分野"),
    courses: [
      "基礎電子物性", "電子物性工学", "半導体デバイス工学", "半導体物性工学",
      "量子力学基礎", "量子物性工学", "光・電子機能マテリアル", "光・電子機能デバイス",
    ],
  },
  {
    label: k("通信系分野"),
    courses: [
      "信号理論基礎", "ディジタル信号処理", "通信システム基礎", "無線通信システム",
      "光通信工学", "電磁波応用", "電磁波工学", "アンテナ・電波伝搬", "超高周波工学", "通信法規",
    ],
  },
  {
    label: k("情報系分野"),
    courses: [
      "コンピュータリテラシ", "計算機ソフトウェア及び演習", "プログラミング応用", "数値計算法",
      "論理回路", "計算機アーキテクチャ", "システム工学", "情報理論基礎", "情報ネットワーク基礎",
      "ネットワークシステム", "生体情報工学",
    ],
  },
  {
    label: k("総合分野"),
    courses: [
      "電子工学インセンティブ", "電子工学キャリアデザイン", "ゼミナール", "電子工学総合演習",
      "電子工学実験Ⅰ", "電子工学実験Ⅱ", "電子工学実験Ⅲ", "電子工学実験Ⅳ",
    ],
  },
  {
    label: k("全分野共通"),
    courses: ["卒業研究"],
  },
];

const bySubject = new Map(fields.flatMap(({ label, courses }) => courses.map((course) => [normName(course), label] as const)));

export const electronicsFieldOf = (subject: string): string => bySubject.get(normName(subject)) ?? k("系統図に記載なし");
