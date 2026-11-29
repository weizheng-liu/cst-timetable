import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildCampusMap } from "./build_campus_routes.mjs";
import { campusRoute, funabashiBuilding } from "../src/lib/campus.ts";

const source = JSON.parse(readFileSync(new URL("../data/campus/funabashi.json", import.meta.url), "utf8"));
const map = buildCampusMap(source);

describe("Funabashi campus routes", () => {
  it("has one continuous, reversible route for each pair of numbered halls", () => {
    expect(map.buildings.map(({ number }) => number)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    expect(Object.keys(map.routes)).toHaveLength(91);
    const edgeKey = (a, b) => JSON.stringify([a, b]);
    const edges = new Set();
    for (const walkway of map.walkways) {
      for (let i = 1; i < walkway.length; i++) {
        edges.add(edgeKey(walkway[i - 1], walkway[i]));
        edges.add(edgeKey(walkway[i], walkway[i - 1]));
      }
    }
    for (const [i, from] of map.buildings.entries()) {
      for (const to of map.buildings.slice(i + 1)) {
        const route = campusRoute(map, from.number, to.number);
        const reverse = campusRoute(map, to.number, from.number);
        expect(route.points[0]).toEqual(from.approach);
        expect(route.points.at(-1)).toEqual(to.approach);
        expect(reverse.points).toEqual([...route.points].reverse());
        expect(reverse.meters).toBe(route.meters);
        let length = 0;
        for (let j = 1; j < route.points.length; j++) {
          const a = route.points[j - 1];
          const b = route.points[j];
          expect(edges.has(edgeKey(a, b))).toBe(true);
          length += Math.hypot(a[0] - b[0], a[1] - b[1]);
        }
        expect(route.meters).toBe(Math.round(length));
      }
    }
    expect(campusRoute(map, 10, 10)).toBeNull();
  });

  it("keeps the outdoor path edges outside building footprints", () => {
    const polygons = [...map.contextBuildings, ...map.buildings.flatMap(({ footprints }) => footprints)];
    const sideOf = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    for (const path of map.walkways) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1];
        const b = path[i];
        for (const polygon of polygons) {
          for (let j = 1; j < polygon.length; j++) {
            const c = polygon[j - 1];
            const d = polygon[j];
            expect(sideOf(a, b, c) * sideOf(a, b, d) < 0 && sideOf(c, d, a) * sideOf(c, d, b) < 0).toBe(false);
          }
        }
      }
    }
  });

  it("derives a destination only for recognized Funabashi rooms", () => {
    expect(funabashiBuilding("船橋", "１０１３")).toBe(10);
    expect(funabashiBuilding("船橋", "644")).toBe(6);
    expect(funabashiBuilding("船橋", "1439A")).toBe(14);
    expect(funabashiBuilding("船橋", "11号館 2階")).toBe(11);
    expect(funabashiBuilding("船橋", "1501")).toBeNull();
    expect(funabashiBuilding("船橋", "ML11")).toBeNull();
    expect(funabashiBuilding("駿河台", "1013")).toBeNull();
  });
});
