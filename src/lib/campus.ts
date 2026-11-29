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

/** フィールドは公開シラバスの校区・教室番号。例: 船橋 1013 → 10号館。 */
export function funabashiBuilding(campus: string | null, room: string | null): number | null {
  if (campus !== "船橋" || !room) return null;
  const name = room.normalize("NFKC").trim();
  const match = /^(1[0-4]|[1-9])\s*号館(?=\s|\d|$)/.exec(name) ?? /^(1[0-4]|[1-9])\d{2}[A-Z]?(?:\s*教室)?$/i.exec(name);
  return match ? Number(match[1]) : null;
}

export function campusRoute(map: CampusMapData, from: number, to: number): CampusRoute | null {
  const route = map.routes[`${Math.min(from, to)}-${Math.max(from, to)}`];
  if (!route) return null;
  return from < to ? route : { ...route, points: [...route.points].reverse() };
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
