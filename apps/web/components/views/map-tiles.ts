/**
 * A basemap under the map view's pins (ADR 0068): tiles from the server
 * the operator names, drawn as plain images in Web Mercator. No map
 * library: the tiles a view needs, and where each goes, are worked out
 * here.
 */
import { fillMapTileUrl } from "@anygriddb/core";

/** Past this latitude Web Mercator has no tile. */
const MAX_LATITUDE = 85.051_128_78;
/**
 * Tiles across the wider side: each is drawn near its own size. A view
 * off the tiles' grid takes one more each way: 49 images at most.
 */
const TILES_ACROSS = 6;
const MAX_ZOOM = 18;
/** The narrowest view: a lone point shows its town, not its doorstep. */
const MIN_SPAN = TILES_ACROSS / 2 ** 14;

type MapPoint = { longitude: number; latitude: number };

/** The part of the world a map shows, in Web Mercator's 0 to 1, and its zoom. */
export type MapViewport = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  zoom: number;
};

/** Shift the view by a fraction of its width and height, kept inside 0 to 1. */
export function panViewport(
  viewport: MapViewport,
  dx: number,
  dy: number,
): MapViewport {
  const spanX = viewport.maxX - viewport.minX;
  const spanY = viewport.maxY - viewport.minY;
  let minX = viewport.minX + dx * spanX;
  let minY = viewport.minY + dy * spanY;
  minX = Math.max(0, Math.min(1 - spanX, minX));
  minY = Math.max(0, Math.min(1 - spanY, minY));
  return {
    ...viewport,
    minX,
    maxX: minX + spanX,
    minY,
    maxY: minY + spanY,
  };
}

/**
 * Zoom in (`delta` above 0) or out around the centre, keeping the map's
 * aspect and the tile budget.
 */
export function zoomViewport(
  viewport: MapViewport,
  delta: number,
  aspect: number,
): MapViewport {
  const factor = delta > 0 ? 0.7 : 1 / 0.7;
  return framed(
    (viewport.minX + viewport.maxX) / 2,
    (viewport.minY + viewport.maxY) / 2,
    (viewport.maxX - viewport.minX) * factor,
    (viewport.maxY - viewport.minY) * factor,
    aspect,
  );
}

type MapTile = {
  key: string;
  url: string;
  /** Its place and size, in percent of the map. */
  left: number;
  top: number;
  width: number;
  height: number;
};

/** A place in Web Mercator: 0 to 1 from west to east and from north to south. */
export function mercator(point: MapPoint): { x: number; y: number } {
  const latitude = Math.max(
    -MAX_LATITUDE,
    Math.min(MAX_LATITUDE, point.latitude),
  );
  const radians = (latitude * Math.PI) / 180;
  return {
    x: (point.longitude + 180) / 360,
    y: (1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2,
  };
}

/** A range of `span` around `middle`, kept inside 0 to 1. */
function around(middle: number, span: number): [number, number] {
  const start = Math.max(0, Math.min(1 - span, middle - span / 2));
  return [start, start + span];
}

function tileRange(min: number, max: number, zoom: number): [number, number] {
  const count = 2 ** zoom;
  return [
    Math.floor(min * count),
    Math.min(count - 1, Math.floor(max * count - 1e-9)),
  ];
}

/**
 * The view that holds every point with a margin, shaped as the map is
 * (`aspect`, its width over its height), or the world when there is no
 * point. A view larger than the world shrinks to it, keeping its shape:
 * the map is never stretched.
 */
export function mapViewport(
  points: readonly MapPoint[],
  aspect: number,
): MapViewport {
  const places = points.map(mercator);
  const xs = places.map((place) => place.x);
  const ys = places.map((place) => place.y);
  const [minX, maxX] =
    places.length > 0 ? [Math.min(...xs), Math.max(...xs)] : [0, 1];
  const [minY, maxY] =
    places.length > 0 ? [Math.min(...ys), Math.max(...ys)] : [0, 1];
  return framed(
    (minX + maxX) / 2,
    (minY + maxY) / 2,
    (maxX - minX) * 1.3,
    (maxY - minY) * 1.3,
    aspect,
  );
}

/**
 * The view of at least `spanX` by `spanY` around a middle: no narrower
 * than a town, widened to the map's shape (`aspect`, its width over its
 * height), then, when larger than the world, shrunk to it whole, so the
 * map is never stretched; and the zoom that lays `TILES_ACROSS` tiles
 * along its wider side.
 */
function framed(
  midX: number,
  midY: number,
  spanX: number,
  spanY: number,
  aspect: number,
): MapViewport {
  const shape = Number.isFinite(aspect) && aspect > 0 ? aspect : 1.5;
  let width = Math.max(spanX, MIN_SPAN);
  let height = Math.max(spanY, MIN_SPAN);
  if (width / height < shape) width = height * shape;
  else height = width / shape;
  // The world is one unit wide and high.
  const over = Math.max(width, height, 1);
  width /= over;
  height /= over;
  const [left, right] = around(midX, width);
  const [top, bottom] = around(midY, height);
  const zoom = Math.max(
    0,
    Math.min(
      MAX_ZOOM,
      Math.floor(Math.log2(TILES_ACROSS / Math.max(width, height))),
    ),
  );
  return { minX: left, maxX: right, minY: top, maxY: bottom, zoom };
}

/** The tiles that cover the view, each with its address and its place. */
export function mapTiles(template: string, viewport: MapViewport): MapTile[] {
  const count = 2 ** viewport.zoom;
  const spanX = viewport.maxX - viewport.minX;
  const spanY = viewport.maxY - viewport.minY;
  const [x0, x1] = tileRange(viewport.minX, viewport.maxX, viewport.zoom);
  const [y0, y1] = tileRange(viewport.minY, viewport.maxY, viewport.zoom);
  const tiles: MapTile[] = [];
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) {
      tiles.push({
        key: `${String(viewport.zoom)}/${String(x)}/${String(y)}`,
        url: fillMapTileUrl(template, viewport.zoom, x, y),
        left: ((x / count - viewport.minX) / spanX) * 100,
        top: ((y / count - viewport.minY) / spanY) * 100,
        width: (1 / count / spanX) * 100,
        height: (1 / count / spanY) * 100,
      });
    }
  }
  return tiles;
}

/** Where a point's pin goes, in percent of the map. */
export function pinPlace(
  point: MapPoint,
  viewport: MapViewport,
): { left: number; top: number } {
  const { x, y } = mercator(point);
  return {
    left: ((x - viewport.minX) / (viewport.maxX - viewport.minX)) * 100,
    top: ((y - viewport.minY) / (viewport.maxY - viewport.minY)) * 100,
  };
}
