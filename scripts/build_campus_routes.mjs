const EARTH_METERS = 6_371_008.8;
const radians = (degrees) => (degrees * Math.PI) / 180;

function shortestFrom(graph, start) {
  const distances = new Map([[start, 0]]);
  const previous = new Map();
  const remaining = new Set(graph.keys());

  while (remaining.size) {
    const next = [...remaining].filter((id) => distances.has(id)).sort((a, b) => distances.get(a) - distances.get(b))[0];
    if (!next) break;
    remaining.delete(next);
    for (const [neighbor, meters] of graph.get(next)) {
      const length = distances.get(next) + meters;
      if (length >= (distances.get(neighbor) ?? Infinity)) continue;
      distances.set(neighbor, length);
      previous.set(neighbor, next);
    }
  }

  return { distances, previous };
}

// Compile the small campus graph at build time. One path serves both directions.
export function buildCampusMap(source) {
  const [west, south, east, north] = source.bounds;
  const longitudeScale = Math.cos(radians((south + north) / 2));
  const project = ([lon, lat]) => [
    Math.round(radians(lon - west) * longitudeScale * EARTH_METERS * 10) / 10,
    Math.round(radians(north - lat) * EARTH_METERS * 10) / 10,
  ];
  const [width, height] = project([east, south]);
  const points = new Map(Object.entries(source.walkNodes).map(([id, point]) => [id, project(point)]));
  const graph = new Map([...points.keys()].map((id) => [id, []]));

  for (const walkway of source.walkways) {
    for (let index = 1; index < walkway.length; index++) {
      const from = walkway[index - 1];
      const to = walkway[index];
      const a = points.get(from);
      const b = points.get(to);
      if (!a || !b || from === to) throw new Error(`Invalid campus path segment: ${from} → ${to}`);
      const meters = Math.hypot(a[0] - b[0], a[1] - b[1]);
      graph.get(from).push([to, meters]);
      graph.get(to).push([from, meters]);
    }
  }

  const halls = [...source.buildings].sort((a, b) => a.number - b.number);
  if (halls.length !== 14 || halls.some((hall, index) => hall.number !== index + 1 || !points.has(hall.approach))) {
    throw new Error("Funabashi campus must have approaches for buildings 1 through 14");
  }

  const routes = {};
  for (const [index, from] of halls.entries()) {
    const { distances, previous } = shortestFrom(graph, from.approach);
    for (const to of halls.slice(index + 1)) {
      const meters = distances.get(to.approach);
      if (!(meters > 0)) throw new Error(`Missing campus route: ${from.number} → ${to.number}`);
      const path = [];
      for (let point = to.approach; point !== undefined; point = previous.get(point)) path.push(points.get(point));
      routes[`${from.number}-${to.number}`] = { meters: Math.round(meters), points: path.reverse() };
    }
  }

  return {
    license: source.license,
    sources: source.verifiedAgainst,
    width,
    height,
    outline: source.campusOutline.map(project),
    roads: source.roads.map(({ major, points }) => ({ major, points: points.map(project) })),
    contextBuildings: source.contextBuildings.map((polygon) => polygon.map(project)),
    walkways: source.walkways.map((walkway) => walkway.map((id) => points.get(id))),
    buildings: halls.map(({ number, approach, footprints }) => ({ number, approach: points.get(approach), footprints: footprints.map((polygon) => polygon.map(project)) })),
    routes,
  };
}
