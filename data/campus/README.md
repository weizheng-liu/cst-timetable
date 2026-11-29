# 船橋キャンパスの地図と徒歩ルート

`funabashi.json` は 1〜14 号館の外形、屋外通路上の到着点、経路計算用の接続点を持つ。`walkways` の配列は連続する屋外通路を表す。`roads` は画面に表示する周辺道路で、経路計算には `walkways` を使う。

`npm run prepare_public` で 91 組の最短経路を計算し、`public/data/campus/funabashi.json` にまとめる。逆方向は座標の並びを反転して表示する。距離は屋外の到着点間で算出し、所要時間は毎分 80 m の目安。出入口や通行条件が変わったときは、通路と到着点を確認してから再生成する。

建物番号は大学の配置図で照合した。OpenStreetMap の 10〜12 号館は名称タグがないため、校舎の位置と輪郭で照合した。14 号館は同じ番号の 2 棟をまとめて表示する。通路は OpenStreetMap の道路と空中写真を参照した概略で、現地での通行可否は確認していない。

- 地理データは © OpenStreetMap contributors、[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)。[著作権と出典](https://www.openstreetmap.org/copyright)
- 建物番号の参照元。[日本大学理工学部の校舎配置図](https://www.cst.nihon-u.ac.jp/news/export/pdf/20260219_2203_05.pdf)
- 屋外通路の参照元。[地理院タイル・全国最新写真](https://maps.gsi.go.jp/#18/35.7240/140.0574/&base=seamlessphoto&ls=seamlessphoto&disp=1)
