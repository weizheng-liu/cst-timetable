import { ArrowLeftRight } from "lucide-preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { campusRoute, campusTravel, loadFunabashiMap, outdoorMinutes, type CampusMapData, type CampusPlace, type CampusPlan, type CampusRoute, type MapPoint } from "../lib/campus";
import { arrivalTiming, classTime, graceDeadline, useDuskClock, type CampusTrip } from "../lib/dusk";
import { t } from "../lib/i18n";

const ROUTE_COLOR = "#dfedba";

function drawMap(canvas: HTMLCanvasElement, data: CampusMapData, route: CampusRoute | null, from: number, to: number, mini: boolean, dusk: boolean) {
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

  ctx.fillStyle = dusk ? "#171b28" : "#151c1a";
  ctx.fillRect(0, 0, data.width, data.height);
  fill(data.outline, dusk ? "#232931" : "#26352e");
  for (const road of data.roads) {
    if (mini && !road.major) continue;
    line(road.points, dusk ? "#4a4058" : road.major ? "#46534b" : "#38463f", mini ? 0.9 : road.major ? 2.8 : 1.4);
  }
  for (const path of data.walkways) line(path, dusk ? "#686773" : "#677968", mini ? 0.65 : 2.1);
  for (const polygon of data.contextBuildings) fill(polygon, dusk ? "#3b3948" : "#405348");
  for (const building of data.buildings) {
    const active = building.number === from || building.number === to;
    for (const polygon of building.footprints) fill(polygon, dusk ? (active ? "#716481" : "#4d455b") : (active ? "#69805b" : "#51655a"));
  }

  if (route) {
    line(route.points, "#172019", mini ? 3.3 : 6);
    line(route.points, ROUTE_COLOR, mini ? 1.8 : 3.5);
  }
  const endpoints = dusk || route ? data.buildings.filter(({ number }) => number === from || number === to) : [];
  for (const building of endpoints) {
    const destination = building.number === to;
    const [x, y] = building.approach;
    const r = (mini ? 2.9 : 4) / scale;
    if (dusk && destination) fill([[x, y - r], [x + r, y], [x, y + r], [x - r, y]], ROUTE_COLOR);
    else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = dusk ? "#efabac" : ROUTE_COLOR;
      ctx.fill();
    }
    ctx.strokeStyle = "#172019";
    ctx.lineWidth = 1 / scale;
    ctx.stroke();
  }

  if (mini) return;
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

export function useCampusData() {
  const [data, setData] = useState<CampusMapData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    loadFunabashiMap().then((map) => { if (active) setData(map); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  return { data, failed };
}

export function CampusCanvas({ data, from, to, mini = false, dusk = false }: { data: CampusMapData; from: number; to: number; mini?: boolean; dusk?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const route = useMemo(() => from && to ? campusRoute(data, from, to) : null, [data, from, to]);
  useEffect(() => {
    const element = canvas.current;
    if (!element || !data) return;
    const draw = () => drawMap(element, data, route, from, to, mini, dusk);
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    return () => observer.disconnect();
  }, [data, route, from, to, mini, dusk]);
  return <canvas ref={canvas} class="campus-canvas" style={{ aspectRatio: `${data.width} / ${data.height}` }} role={mini ? undefined : "img"} aria-hidden={mini || undefined} aria-label={mini ? undefined : route ? t("{a}号館から{b}号館への徒歩ルート", { a: from, b: to }) : t("船橋キャンパスの1〜14号館")} />;
}

export function placeLabel(place: CampusPlace) {
  return place.floor === null ? t("{n}号館", { n: place.building }) : t("{n}号館 {f}階", { n: place.building, f: place.floor });
}

export function TripTimes({ trip, travel, now }: { trip: CampusTrip; travel: ReturnType<typeof campusTravel>; now: number }) {
  const timing = travel && arrivalTiming(trip.startsAt, travel.total, now, trip.availableAt);
  return (
    <div class="campus-trip-times" data-status={timing ? timing.status : undefined}>
      {timing && (
        <strong class="campus-trip-advice num">
          {timing.status === "buffered"
            ? t("{time} までの出発がおすすめ", { time: classTime(timing.recommended) })
            : <>{t(timing.afterClass ? "授業後に出発で {time} 到着見込み" : "今出発で {time} 到着見込み", { time: classTime(timing.arrival) })}<span> · {t(timing.status === "onTime" ? "開始に間に合う見込み" : timing.status === "grace" ? "猶予内の見込み" : "猶予を過ぎる見込み")}</span></>}
        </strong>
      )}
      <span class="num">{t("{start} 開始 · 猶予は {latest} 前まで", { start: classTime(trip.startsAt), latest: classTime(graceDeadline(trip.startsAt)) })}</span>
    </div>
  );
}

const FLOORS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
interface MapProps {
  destination?: number;
  initial?: CampusPlan;
  dusk?: boolean;
  trip?: CampusTrip;
  onPlanChange?: (plan: CampusPlan) => void;
}

export function CampusMap({ destination, initial, dusk = false, trip, onPlanChange }: MapProps) {
  const { data, failed } = useCampusData();
  const [plan, setPlan] = useState<CampusPlan>(() => initial ?? { from: null, to: destination ? { building: destination, floor: null } : null });
  const from = plan.from?.building ?? 0;
  const to = plan.to?.building ?? 0;
  const route = data && from && to ? campusRoute(data, from, to) : null;
  const travel = dusk ? campusTravel(plan, route) : null;
  const now = useDuskClock(!!trip);
  const change = (next: CampusPlan) => { setPlan(next); onPlanChange?.(next); };
  const setBuilding = (side: keyof CampusPlan, building: number) => change({ ...plan, [side]: building ? { building, floor: null } : null });
  const setFloor = (side: keyof CampusPlan, floor: number | null) => {
    const place = plan[side];
    if (place) change({ ...plan, [side]: { building: place.building, floor } });
  };

  if (failed) return <div class="empty-state" role="alert">{t("キャンパスマップを読み込めませんでした。")}</div>;
  if (!data) return <div class="empty-state" role="status">{t("キャンパスマップを読み込み中")}</div>;

  const buildingOptions = () => data.buildings.map(({ number }) => <option key={number} value={number}>{t("{n}号館", { n: number })}</option>);
  const floorPicker = (side: keyof CampusPlan) => (
    <label>
      <span>{t(side === "from" ? "出発階" : "到着階")}</span>
      <select disabled={!plan[side]} value={plan[side]?.floor ?? 0} onChange={(event) => setFloor(side, Number(event.currentTarget.value) || null)}>
        <option value={0}>{t("階を選ぶ")}</option>
        {FLOORS.map((floor) => <option key={floor} value={floor}>{t("{f}階", { f: floor })}</option>)}
      </select>
    </label>
  );
  return (
    <section class="campus-map" aria-label={t("船橋キャンパスマップ")}>
      <div class="campus-route-controls">
        <label>
          <span>{t("出発する建物")}</span>
          <select value={from} onChange={(event) => setBuilding("from", Number(event.currentTarget.value))}>
            <option value={0}>{t("建物を選ぶ")}</option>
            {buildingOptions()}
          </select>
        </label>
        {trip ? <span /> : <button type="button" class="campus-swap" aria-label={t("出発と到着を入れ替える")} disabled={!from || !to || (from === to && (!dusk || plan.from?.floor === plan.to?.floor))} onClick={() => change({ from: plan.to, to: plan.from })}>
          <ArrowLeftRight size={17} aria-hidden="true" />
        </button>}
        <label>
          <span>{t("到着する建物")}</span>
          <select value={to} disabled={!!trip} onChange={(event) => setBuilding("to", Number(event.currentTarget.value))}>
            <option value={0}>{t("建物を選ぶ")}</option>
            {buildingOptions()}
          </select>
        </label>
        {dusk && <>{floorPicker("from")}<span />{floorPicker("to")}</>}
      </div>
      <CampusCanvas data={data} from={from} to={to} dusk={dusk} />
      <div class="campus-route-info" aria-live="polite">
        {travel && plan.from && plan.to ? (
          <>
            <b>{placeLabel(plan.from)} → {placeLabel(plan.to)}</b>
            <span><strong class="num">{t("徒歩約 {n} 分", { n: travel.minutes })}</strong>{route && <> · {route.meters} m</>}</span>
            <span>{t("屋外 {out} · 階段 {stairs} · 建物内の移動 {inside}", { out: durationLabel(travel.outdoors), stairs: durationLabel(travel.stairs), inside: durationLabel(travel.indoors - travel.stairs) })}</span>
          </>
        ) : route ? (
          <>
            <b>{t("{n}号館", { n: from })} → {t("{n}号館", { n: to })}</b>
            <span><strong class="num">{route.meters} m</strong> · {t(dusk ? "屋外だけで約 {n} 分" : "徒歩約 {n} 分", { n: outdoorMinutes(route.meters) })}</span>
          </>
        ) : (
          <span>{from && from === to ? t("出発と到着は同じ建物です。") : t("出発と到着の建物を選ぶと徒歩ルートを表示します。")}</span>
        )}
        {dusk && from > 0 && to > 0 && !travel && <span>{t("階を選ぶと建物内の時間も見積もれます。")}</span>}
      </div>
      {trip && <TripTimes trip={trip} travel={travel} now={now} />}
      <p class="campus-note">{t(dusk ? "建物内は階段と廊下の推定です。授業開始までに余裕を 2 分取り、到着の猶予は設定上 10 分です。" : "屋外通路を使った目安です。現地の案内に従ってください。")}</p>
      <div class="campus-attribution">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>
        <a href="https://www.cst.nihon-u.ac.jp/news/export/pdf/20260219_2203_05.pdf" target="_blank" rel="noopener noreferrer">{t("大学の校舎配置図")}</a>
        <a href="https://maps.gsi.go.jp/#18/35.7240/140.0574/&base=seamlessphoto&ls=seamlessphoto&disp=1" target="_blank" rel="noopener noreferrer">{t("国土地理院の空中写真")}</a>
      </div>
    </section>
  );
}

function durationLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return minutes ? t("{m}分 {s}秒", { m: minutes, s: seconds % 60 }) : t("{s}秒", { s: seconds });
}
