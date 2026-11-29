import { ArrowLeftRight } from "lucide-preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { campusRoute, loadFunabashiMap, type CampusMapData, type CampusRoute, type MapPoint } from "../lib/campus";
import { t } from "../lib/i18n";

const ROUTE_COLOR = "#dfedba";

function drawMap(canvas: HTMLCanvasElement, data: CampusMapData, route: CampusRoute | null, from: number, to: number) {
  const width = canvas.clientWidth;
  if (!width) return;
  const scale = width / data.width;
  const density = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(data.height * scale * density);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(scale * density, scale * density);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const trace = (points: MapPoint[]) => {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
  };
  const fill = (points: MapPoint[], color: string) => {
    trace(points);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  const line = (points: MapPoint[], color: string, pixels: number) => {
    trace(points);
    ctx.strokeStyle = color;
    ctx.lineWidth = pixels / scale;
    ctx.stroke();
  };

  ctx.fillStyle = "#151c1a";
  ctx.fillRect(0, 0, data.width, data.height);
  fill(data.outline, "#26352e");
  for (const road of data.roads) line(road.points, road.major ? "#46534b" : "#38463f", road.major ? 2.8 : 1.4);
  for (const path of data.walkways) line(path, "#677968", 2.1);
  for (const polygon of data.contextBuildings) fill(polygon, "#405348");
  for (const building of data.buildings) {
    const active = building.number === from || building.number === to;
    for (const polygon of building.footprints) fill(polygon, active ? "#69805b" : "#51655a");
  }

  if (route) {
    line(route.points, "#172019", 6);
    line(route.points, ROUTE_COLOR, 3.5);
    for (const point of [route.points[0], route.points[route.points.length - 1]]) {
      ctx.beginPath();
      ctx.arc(...point, 4 / scale, 0, Math.PI * 2);
      ctx.fillStyle = ROUTE_COLOR;
      ctx.fill();
      ctx.strokeStyle = "#172019";
      ctx.lineWidth = 1.5 / scale;
      ctx.stroke();
    }
  }

  ctx.font = `700 ${11 / scale}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 2.5 / scale;
  ctx.strokeStyle = "#18211d";
  for (const building of data.buildings) {
    const polygon = building.footprints[0];
    const xs = polygon.map(([x]) => x);
    const ys = polygon.map(([, y]) => y);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2;
    const y = (Math.min(...ys) + Math.max(...ys)) / 2;
    ctx.fillStyle = building.number === from || building.number === to ? ROUTE_COLOR : "#f4f6f0";
    ctx.strokeText(String(building.number), x, y);
    ctx.fillText(String(building.number), x, y);
  }
}

export function CampusMap({ destination }: { destination?: number }) {
  const [data, setData] = useState<CampusMapData | null>(null);
  const [failed, setFailed] = useState(false);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(destination ?? 0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const route = data && from && to ? campusRoute(data, from, to) : null;

  useEffect(() => {
    let active = true;
    loadFunabashiMap().then((map) => { if (active) setData(map); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!element || !data) return;
    const draw = () => drawMap(element, data, route, from, to);
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    return () => observer.disconnect();
  }, [data, route, from, to]);

  if (failed) return <div class="empty-state" role="alert">{t("キャンパスマップを読み込めませんでした。")}</div>;
  if (!data) return <div class="empty-state" role="status">{t("キャンパスマップを読み込み中")}</div>;

  const buildingOptions = () => data.buildings.map(({ number }) => <option key={number} value={number}>{t("{n}号館", { n: number })}</option>);
  return (
    <section class="campus-map" aria-label={t("船橋キャンパスマップ")}>
      <div class="campus-route-controls">
        <label>
          <span>{t("出発する建物")}</span>
          <select value={from} onChange={(event) => setFrom(Number(event.currentTarget.value))}>
            <option value={0}>{t("建物を選ぶ")}</option>
            {buildingOptions()}
          </select>
        </label>
        <button type="button" class="campus-swap" aria-label={t("出発と到着を入れ替える")} disabled={!from || !to || from === to} onClick={() => { setFrom(to); setTo(from); }}>
          <ArrowLeftRight size={17} aria-hidden="true" />
        </button>
        <label>
          <span>{t("到着する建物")}</span>
          <select value={to} onChange={(event) => setTo(Number(event.currentTarget.value))}>
            <option value={0}>{t("建物を選ぶ")}</option>
            {buildingOptions()}
          </select>
        </label>
      </div>
      <canvas ref={canvas} class="campus-canvas" style={{ aspectRatio: `${data.width} / ${data.height}` }} role="img" aria-label={route ? t("{a}号館から{b}号館への徒歩ルート", { a: from, b: to }) : t("船橋キャンパスの1〜14号館")} />
      <div class="campus-route-info" aria-live="polite">
        {route ? (
          <>
            <b>{t("{n}号館", { n: from })} → {t("{n}号館", { n: to })}</b>
            <span><strong class="num">{route.meters} m</strong> · {t("徒歩約 {n} 分", { n: Math.ceil(route.meters / 80) })}</span>
          </>
        ) : (
          <span>{from && from === to ? t("出発と到着は同じ建物です。") : t("出発と到着の建物を選ぶと徒歩ルートを表示します。")}</span>
        )}
      </div>
      <p class="campus-note">{t("屋外通路を使った目安です。現地の案内に従ってください。")}</p>
      <div class="campus-attribution">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
        <a href="https://www.cst.nihon-u.ac.jp/news/export/pdf/20260219_2203_05.pdf" target="_blank" rel="noopener noreferrer">{t("大学の校舎配置図")}</a>
        <a href="https://maps.gsi.go.jp/#18/35.7240/140.0574/&base=seamlessphoto&ls=seamlessphoto&disp=1" target="_blank" rel="noopener noreferrer">{t("国土地理院の空中写真")}</a>
      </div>
    </section>
  );
}
