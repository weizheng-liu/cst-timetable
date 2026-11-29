export type MapPoint = [number, number];

export interface CampusRoute {
  meters: number;
  points: MapPoint[];
}

export interface CampusMapData {
  width: number;
  height: number;
  outline: MapPoint[];
  roads: { major: boolean; points: MapPoint[] }[];
  contextBuildings: MapPoint[][];
  walkways: MapPoint[][];
  buildings: { number: number; approach: MapPoint; footprints: MapPoint[][] }[];
  routes: Record<string, CampusRoute>;
}

export interface CampusPlace {
  building: number;
  floor: number | null;
  room?: string;
}

export interface CampusPlan {
  from: CampusPlace | null;
  to: CampusPlace | null;
}

const FLOOR_CODE_BUILDINGS = new Set([3, 6, 7, 8, 9, 10, 11, 12, 13, 14]);

/** フィールドは公開シラバスの校区・教室番号。例: 船橋 1013 → 10号館。 */
export function funabashiBuilding(campus: string | null, room: string | null): number | null {
  if (campus !== "船橋" || !room) return null;
  const name = room.normalize("NFKC").trim();
  const match = /^(1[0-4]|[1-9])\s*号館(?=\s|\d|$)/.exec(name) ?? /^(1[0-4]|[1-9])\d{2}[A-Z]?(?:\s*教室)?$/i.exec(name);
  return match ? Number(match[1]) : null;
}

/** 階数コードは大学の配置図に凡例がある校舎のみ使う。0 は推測しない。 */
export function funabashiPlace(campus: string | null, room: string | null): CampusPlace | null {
  const building = funabashiBuilding(campus, room);
  if (!building || !room) return null;
  const name = room.normalize("NFKC").trim();
  const explicit = /(?:号館|\s)\s*([1-9])\s*(?:階|楼|F)(?=\s|\d|$)/i.exec(name);
  const coded = /^[0-9]{3,4}[A-Z]?(?:\s*教室)?$/i.test(name) && FLOOR_CODE_BUILDINGS.has(building) ? Number(name[String(building).length]) : 0;
  return { building, floor: Number(explicit?.[1] ?? coded) || null, room: name };
}

export function campusRoute(map: CampusMapData, from: number, to: number): CampusRoute | null {
  const route = map.routes[`${Math.min(from, to)}-${Math.max(from, to)}`];
  if (!route) return null;
  return from < to ? route : { ...route, points: [...route.points].reverse() };
}

const WALK_METERS_PER_MINUTE = 80;
// 実測値がないため、1 階の出入口と階段・廊下の一律の目安を使う。
const FLOOR_UP_SECONDS = 40;
const FLOOR_DOWN_SECONDS = 30;
const CORRIDOR_SECONDS = 25;

export const outdoorMinutes = (meters: number) => Math.ceil(meters / WALK_METERS_PER_MINUTE);

export function campusTravel(plan: CampusPlan, route: CampusRoute | null) {
  const { from, to } = plan;
  if (!from || !to || from.floor === null || to.floor === null) return null;
  const sameBuilding = from.building === to.building;
  if (!sameBuilding && !route) return null;
  const sameRoom = sameBuilding && from.floor === to.floor && from.room && from.room === to.room;
  const floorSeconds = (start: number, end: number) => end >= start ? (end - start) * FLOOR_UP_SECONDS : (start - end) * FLOOR_DOWN_SECONDS;
  const stairs = sameBuilding ? floorSeconds(from.floor, to.floor) : floorSeconds(from.floor, 1) + floorSeconds(1, to.floor);
  const indoors = sameRoom ? 0 : stairs + CORRIDOR_SECONDS * (sameBuilding ? 1 : 2);
  const outdoors = sameBuilding ? 0 : Math.ceil((route?.meters ?? 0) * 60 / WALK_METERS_PER_MINUTE);
  const total = indoors + outdoors;
  return { indoors, outdoors, stairs, total, minutes: Math.ceil(total / 60) };
}

let request: Promise<CampusMapData> | null = null;

export function loadFunabashiMap(): Promise<CampusMapData> {
  return (request ??= fetch(`${import.meta.env.BASE_URL}data/campus/funabashi.json`)
    .then((response) => {
      if (!response.ok) throw new Error(`Campus map: ${response.status}`);
      return response.json() as Promise<CampusMapData>;
    })
    .catch((error) => {
      request = null;
      throw error;
    }));
}
