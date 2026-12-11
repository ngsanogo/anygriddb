import { describe, expect, it } from "vitest";
import {
  mapTiles,
  mapViewport,
  mercator,
  panViewport,
  pinPlace,
  zoomViewport,
} from "./map-tiles";

const template = "https://tiles.example.org/{z}/{x}/{y}.png";
const paris = { longitude: 2.35, latitude: 48.85 };
const tokyo = { longitude: 139.69, latitude: 35.68 };

describe("a place in Web Mercator", () => {
  it("puts the equator and the prime meridian in the middle", () => {
    expect(mercator({ longitude: 0, latitude: 0 })).toEqual({ x: 0.5, y: 0.5 });
    expect(mercator({ longitude: -180, latitude: 0 }).x).toBe(0);
    expect(mercator({ longitude: 180, latitude: 0 }).x).toBe(1);
  });

  it("stops at the last tile toward the poles", () => {
    expect(mercator({ longitude: 0, latitude: 90 }).y).toBeCloseTo(0, 9);
    expect(mercator({ longitude: 0, latitude: -90 }).y).toBeCloseTo(1, 9);
    expect(mercator({ longitude: 0, latitude: 60 }).y).toBeCloseTo(0.2904, 4);
  });
});

describe("the view of a map and its tiles", () => {
  it("shows a lone point with its town, in the middle, shaped as the map", () => {
    const viewport = mapViewport([paris], 1.5);
    expect(viewport.zoom).toBe(13);
    const spanX = viewport.maxX - viewport.minX;
    const spanY = viewport.maxY - viewport.minY;
    expect(spanX / spanY).toBeCloseTo(1.5, 9);
    const pin = pinPlace(paris, viewport);
    expect(pin.left).toBeCloseTo(50, 6);
    expect(pin.top).toBeCloseTo(50, 6);
    const tiles = mapTiles(template, viewport);
    // Paris at zoom 13, as every tile server numbers it.
    expect(tiles.map((tile) => tile.url)).toContain(
      "https://tiles.example.org/13/4149/2818.png",
    );
    expect(tiles.length).toBeGreaterThanOrEqual(12);
    expect(tiles.length).toBeLessThanOrEqual(64);
    // Tiles are square on the map: as wide in pixels as they are high.
    const [tile] = tiles;
    expect((tile?.width ?? 0) * 1.5).toBeCloseTo(tile?.height ?? 0, 6);
  });

  it("holds every point with a margin, and covers the view with tiles", () => {
    const viewport = mapViewport([paris, tokyo], 2);
    for (const point of [paris, tokyo]) {
      const pin = pinPlace(point, viewport);
      expect(pin.left).toBeGreaterThan(5);
      expect(pin.left).toBeLessThan(95);
      expect(pin.top).toBeGreaterThan(0);
      expect(pin.top).toBeLessThan(100);
    }
    const tiles = mapTiles(template, viewport);
    expect(Math.min(...tiles.map((tile) => tile.left))).toBeLessThanOrEqual(0);
    expect(
      Math.max(...tiles.map((tile) => tile.left + tile.width)),
    ).toBeGreaterThanOrEqual(100);
    expect(Math.min(...tiles.map((tile) => tile.top))).toBeLessThanOrEqual(0);
    expect(
      Math.max(...tiles.map((tile) => tile.top + tile.height)),
    ).toBeGreaterThanOrEqual(100);
  });

  it("shows the world without a point, never stretched and never past its edge", () => {
    for (const aspect of [0.5, 1, 1.5, 3, Number.NaN]) {
      const viewport = mapViewport([], aspect);
      const shape = Number.isFinite(aspect) ? aspect : 1.5;
      const spanX = viewport.maxX - viewport.minX;
      const spanY = viewport.maxY - viewport.minY;
      expect(spanX / spanY).toBeCloseTo(shape, 9);
      expect(viewport.minX).toBeGreaterThanOrEqual(0);
      expect(viewport.maxX).toBeLessThanOrEqual(1);
      expect(viewport.minY).toBeGreaterThanOrEqual(0);
      expect(viewport.maxY).toBeLessThanOrEqual(1);
      expect(mapTiles(template, viewport).length).toBeLessThanOrEqual(64);
    }
  });

  it("asks for no tile past the last of a zoom, at the world's corner", () => {
    const corner = { longitude: 179.99, latitude: -85 };
    const tiles = mapTiles(template, mapViewport([corner], 1.5));
    const last = 2 ** 13 - 1;
    for (const tile of tiles) {
      const [, x, y] = tile.key.split("/").map(Number);
      expect(x).toBeLessThanOrEqual(last);
      expect(y).toBeLessThanOrEqual(last);
    }
  });

  it("pans and zooms without leaving the world", () => {
    const base = mapViewport([paris, tokyo], 1.5);
    const panned = panViewport(base, 0.2, -0.1);
    expect(panned.minX).toBeGreaterThanOrEqual(0);
    expect(panned.maxX).toBeLessThanOrEqual(1);
    expect(panned.minY).toBeGreaterThanOrEqual(0);
    expect(panned.maxY).toBeLessThanOrEqual(1);
    expect(panned.maxX - panned.minX).toBeCloseTo(base.maxX - base.minX, 9);
    const closer = zoomViewport(base, 1, 1.5);
    expect(closer.maxX - closer.minX).toBeLessThan(base.maxX - base.minX);
    const wider = zoomViewport(base, -1, 1.5);
    expect(wider.maxX - wider.minX).toBeGreaterThan(base.maxX - base.minX);
  });

  it("stops at the world's edge, and at the closest and widest zoom", () => {
    const west = panViewport(mapViewport([paris], 1.5), -1000, 0);
    expect(west.minX).toBe(0);
    expect(panViewport(west, -1, 0)).toEqual(west);
    let view = mapViewport([paris, tokyo], 1.5);
    for (let step = 0; step < 40; step += 1) view = zoomViewport(view, 1, 1.5);
    expect(zoomViewport(view, 1, 1.5)).toEqual(view);
    for (let step = 0; step < 40; step += 1) view = zoomViewport(view, -1, 1.5);
    expect(view.maxX - view.minX).toBeLessThanOrEqual(1);
    expect(view.maxY - view.minY).toBeLessThanOrEqual(1);
    expect(zoomViewport(view, -1, 1.5)).toEqual(view);
  });
  it("keeps the map's shape when zoomed out past the world", () => {
    for (const aspect of [1.5, 2, 0.6]) {
      const shape = (view: {
        minX: number;
        maxX: number;
        minY: number;
        maxY: number;
      }) => (view.maxX - view.minX) / (view.maxY - view.minY);
      const world = mapViewport([], aspect);
      let view = world;
      for (let step = 0; step < 4; step += 1) {
        view = zoomViewport(view, -1, aspect);
        expect(shape(view)).toBeCloseTo(aspect, 9);
      }
      expect(view.maxX - view.minX).toBeCloseTo(world.maxX - world.minX, 9);
      expect(view.maxY - view.minY).toBeCloseTo(world.maxY - world.minY, 9);
      expect(view.zoom).toBe(world.zoom);
    }
  });
  it("asks for 49 tiles at most, wherever the points and whatever the shape", () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    for (let draw = 0; draw < 400; draw += 1) {
      const points = Array.from({ length: 1 + Math.floor(next() * 4) }, () => ({
        longitude: next() * 360 - 180,
        latitude: next() * 170 - 85,
      }));
      const aspect = 0.3 + next() * 3;
      let view = mapViewport(points, aspect);
      for (let step = 0; step < 6; step += 1) {
        expect(mapTiles(template, view).length).toBeLessThanOrEqual(49);
        view = zoomViewport(
          panViewport(view, next() - 0.5, next() - 0.5),
          next() < 0.5 ? 1 : -1,
          aspect,
        );
      }
    }
  });

  it("moves by the part of the view asked, down as well as across", () => {
    const view = { minX: 0.2, maxX: 0.4, minY: 0.3, maxY: 0.4, zoom: 5 };
    const moved = panViewport(view, 0.5, 0.25);
    expect(moved.minX).toBeCloseTo(0.3, 12);
    expect(moved.maxX).toBeCloseTo(0.5, 12);
    expect(moved.minY).toBeCloseTo(0.325, 12);
    expect(moved.maxY).toBeCloseTo(0.425, 12);
    expect(moved.zoom).toBe(5);
    const south = panViewport(view, 0, 100);
    expect(south.maxY).toBe(1);
    expect(south.minY).toBeCloseTo(0.9, 12);
  });

  it("zooms around the middle of the view", () => {
    const view = { minX: 0.2, maxX: 0.5, minY: 0.3, maxY: 0.5, zoom: 4 };
    const closer = zoomViewport(view, 1, 1.5);
    expect((closer.minX + closer.maxX) / 2).toBeCloseTo(0.35, 12);
    expect((closer.minY + closer.maxY) / 2).toBeCloseTo(0.4, 12);
    expect(closer.maxX - closer.minX).toBeCloseTo(0.21, 12);
  });

  it("keeps a point at the world's eastern edge inside the world", () => {
    const view = mapViewport([{ longitude: 179.99, latitude: -60 }], 1.5);
    expect(view.maxX).toBeLessThanOrEqual(1);
    expect(view.maxX).toBeCloseTo(1, 5);
    expect(view.minX).toBeGreaterThan(0.99);
    const pin = pinPlace({ longitude: 179.99, latitude: -60 }, view);
    expect(pin.left).toBeGreaterThan(50);
    expect(pin.left).toBeLessThan(100);
  });

  it("holds points north and south of each other on a tall map, with a margin", () => {
    const north = { longitude: 10, latitude: 60 };
    const south = { longitude: 10, latitude: 40 };
    const view = mapViewport([north, south], 0.6);
    expect(pinPlace(north, view).top).toBeCloseTo(11.54, 1);
    expect(pinPlace(south, view).top).toBeCloseTo(88.46, 1);
    expect(pinPlace(north, view).left).toBeCloseTo(50, 6);
  });

  it("takes a shape it cannot use as a usual map's", () => {
    const shaped = (aspect: number) => {
      const view = mapViewport([paris], aspect);
      return (view.maxX - view.minX) / (view.maxY - view.minY);
    };
    for (const aspect of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(shaped(aspect)).toBeCloseTo(1.5, 9);
    }
  });

  it("asks for the tiles the view covers, none beside it", () => {
    const tiles = mapTiles(template, {
      minX: 0,
      maxX: 0.5,
      minY: 0.5,
      maxY: 1,
      zoom: 1,
    });
    expect(tiles).toEqual([
      {
        key: "1/0/1",
        url: "https://tiles.example.org/1/0/1.png",
        left: 0,
        top: 0,
        width: 100,
        height: 100,
      },
    ]);
  });
});
