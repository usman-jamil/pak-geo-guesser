import { geoConicConformal, geoContains, geoPath, type GeoPermissibleObjects, type GeoProjection } from 'd3-geo';
import { select } from 'd3-selection';
import { zoom as d3Zoom, zoomIdentity, type D3ZoomEvent, type ZoomTransform } from 'd3-zoom';
import { feature, merge, mesh } from 'topojson-client';
import type { GeometryCollection, GeometryObject } from 'topojson-specification';
import type { MapTopology, UnitProperties } from '@pkgeo/data';
import {
  DEFAULT_STYLE,
  FIT_PADDING_RATIO,
  LINE_WIDTH,
  MIN_VISIBLE_SPAN_KM,
  NEIGHBOUR_LABELS,
  PROJECTION,
  RIVER_MAJOR_MAX_RANK,
  type MapStyle,
} from './config';
import { placeLabels, type LabelBox } from './labels';
import { kmPerPixel, maxZoom } from './zoom-limits';

export type MapLayer = 'elevation' | 'lakes' | 'rivers' | 'roads' | 'districtLines' | 'provinceLines' | 'controlLine' | 'neighbours' | 'labels';

/** A named point drawn over the map. The game never passes these; the map lab does. */
export interface MapLabel {
  id: string;
  lon: number;
  lat: number;
  text: string;
  /** Lower numbers win when two labels collide. */
  priority: number;
  /** The label and its marker appear once the zoom factor reaches this value. */
  minZoom: number;
  /**
   * A dot for settlements (the default), a triangle for peaks, or none for the
   * name of an area such as a mountain range. An area name is centred on its
   * point, drawn larger, and has no marker.
   */
  marker?: 'dot' | 'triangle' | 'none';
  /** The label disappears once the zoom factor passes this value. Area names stop making sense close up. */
  maxZoom?: number;
  /** Overrides the default text colour for this kind of label. */
  color?: string;
  /** Overrides the default font size in CSS pixels. */
  fontSize?: number;
}

export interface MapView {
  /** Current zoom factor; 1 shows the whole country. */
  zoom: number;
  maxZoom: number;
  /** Kilometres of ground across the shorter side of the viewport. */
  visibleSpanKm: number;
  eligibleLabels: number;
  shownLabels: number;
}

export interface MapPoint {
  lon: number;
  lat: number;
  /** False when the point is outside the border; such taps are ignored by the game. */
  inside: boolean;
}

export interface MapOptions {
  style?: Partial<MapStyle>;
  /** CSS font-family for every label. The app is responsible for loading the font. */
  fontFamily?: string;
  hiddenLayers?: MapLayer[];
}

export interface PakistanMap {
  /** Returns to the full view of the country. */
  reset(): void;
  setLayerVisible(layer: MapLayer, visible: boolean): void;
  setLabels(labels: readonly MapLabel[]): void;
  /** Converts a pointer position (client coordinates) to a point on the ground. */
  pointAt(clientX: number, clientY: number): MapPoint | null;
  onViewChange(listener: (view: MapView) => void): () => void;
  destroy(): void;
}

interface LayerPaths {
  land: Path2D;
  /** One path per elevation band, lowest threshold first. */
  elevation: Path2D[];
  outline: Path2D;
  districtLines: Path2D;
  provinceLines: Path2D;
  controlLine: Path2D;
  lakes: Path2D;
  riversMajor: Path2D;
  riversMinor: Path2D;
  roadsMajor: Path2D;
  roadsMinor: Path2D;
}

interface LabelState {
  label: MapLabel;
  element: HTMLElement;
  width: number;
  height: number;
  /** Position in projected pixels at zoom 1. */
  x: number;
  y: number;
}

const LABEL_GAP_ABOVE_DOT = 3;
const DOT_RADIUS = 2.6;

/**
 * Creates the map inside `container`: one 2D canvas for every vector layer and a
 * DOM overlay for text. Plain TypeScript; no framework.
 */
export function createPakistanMap(container: HTMLElement, topology: MapTopology, options: MapOptions = {}): PakistanMap {
  const style: MapStyle = { ...DEFAULT_STYLE, ...options.style };
  const fontFamily = options.fontFamily ?? 'serif';
  const hidden = new Set<MapLayer>(options.hiddenLayers ?? []);
  const listeners = new Set<(view: MapView) => void>();

  // ---- DOM ------------------------------------------------------------------

  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab';
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
  overlay.dir = 'rtl';
  overlay.lang = 'ur';
  container.append(canvas, overlay);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  const ctx: CanvasRenderingContext2D = context;

  const makeLabelElement = (text: string, color: string, fontSize: number) => {
    const el = document.createElement('span');
    el.textContent = text;
    el.style.cssText =
      `position:absolute;left:0;top:0;white-space:nowrap;line-height:1.7;visibility:hidden;will-change:transform;` +
      `font-family:${fontFamily};font-size:${fontSize}px;color:${color};` +
      `text-shadow:0 0 3px ${style.labelHalo},0 0 3px ${style.labelHalo},0 0 2px ${style.labelHalo}`;
    overlay.append(el);
    return el;
  };

  // ---- Geometry that does not depend on the viewport ---------------------------

  const units = topology.objects.units;
  const unitGeometries = units.geometries as Array<GeometryObject<UnitProperties>>;
  const collection = <P extends object>(geometries: Array<GeometryObject<P>>): GeometryCollection<P> => ({
    type: 'GeometryCollection',
    geometries,
  });
  const asGeo = (object: GeometryCollection<object>) =>
    feature(topology as never, object as never) as unknown as GeoPermissibleObjects;
  // TopoJSON types allow a geometry to carry no properties at all.
  const props = <P extends object>(g: GeometryObject<P>) => (g.properties ?? {}) as Partial<P>;
  const administered = (g: GeometryObject<UnitProperties>) => props(g).administered === true;

  // The whole official outline as one shape, and the lines inside it.
  const land = merge(topology as never, unitGeometries as never) as unknown as GeoPermissibleObjects;
  const outlineLine = mesh(topology as never, units as never, (a, b) => a === b) as unknown as GeoPermissibleObjects;
  const provinceLine = mesh(
    topology as never,
    units as never,
    (a, b) => a !== b && administered(a as never) && administered(b as never),
  ) as unknown as GeoPermissibleObjects;
  // Lines between districts of the same province. The game does not draw these
  // while a question is open: they would turn a district question into "pick a cell".
  const districtLine = mesh(
    topology as never,
    topology.objects.districts as never,
    (a, b) => a !== b && props(a as never as GeometryObject<UnitProperties & { unit: string }>).unit === props(b as never as GeometryObject<UnitProperties & { unit: string }>).unit,
  ) as unknown as GeoPermissibleObjects;
  // The line between administered and non-administered parts of the outline.
  const controlLine = mesh(
    topology as never,
    units as never,
    (a, b) => a !== b && administered(a as never) !== administered(b as never),
  ) as unknown as GeoPermissibleObjects;

  const elevationBands = [...topology.objects.elevation.geometries]
    .sort((a, b) => (props(a).elevation ?? 0) - (props(b).elevation ?? 0))
    .map((g) => asGeo(collection([g])));
  const rivers = topology.objects.rivers.geometries;
  const roads = topology.objects.roads.geometries;
  const geo = {
    lakes: asGeo(topology.objects.lakes),
    riversMajor: asGeo(collection(rivers.filter((g) => (props(g).rank ?? 99) <= RIVER_MAJOR_MAX_RANK))),
    riversMinor: asGeo(collection(rivers.filter((g) => (props(g).rank ?? 99) > RIVER_MAJOR_MAX_RANK))),
    roadsMajor: asGeo(collection(roads.filter((g) => props(g).kind === 'Major Highway'))),
    roadsMinor: asGeo(collection(roads.filter((g) => props(g).kind !== 'Major Highway'))),
  };

  // ---- State that follows the viewport ----------------------------------------

  let width = 0;
  let height = 0;
  let dpr = 1;
  let projection: GeoProjection = geoConicConformal();
  let paths: LayerPaths | null = null;
  let transform: ZoomTransform = zoomIdentity;
  let zoomLimit = 1;
  let groundKmPerPixel = 1;
  let frame = 0;
  let destroyed = false;
  let labels: LabelState[] = [];
  let lastCounts = { eligible: 0, shown: 0 };

  const neighbours: LabelState[] = NEIGHBOUR_LABELS.map((n, i) => ({
    label: { id: `neighbour-${i}`, lon: n.lon, lat: n.lat, text: n.text, priority: 0, minZoom: 0 },
    element: makeLabelElement(n.text, style.neighbourLabel, 18),
    width: 0,
    height: 0,
    x: 0,
    y: 0,
  }));

  const zoomBehavior = d3Zoom<HTMLCanvasElement, unknown>().on('zoom', (event: D3ZoomEvent<HTMLCanvasElement, unknown>) => {
    transform = event.transform;
    requestDraw();
  });
  const selection = select(canvas);
  selection.call(zoomBehavior);
  // Double-tap must not zoom: in the game a tap places the answer pin.
  selection.on('dblclick.zoom', null);
  canvas.addEventListener('pointerdown', () => (canvas.style.cursor = 'grabbing'));
  canvas.addEventListener('pointerup', () => (canvas.style.cursor = 'grab'));

  function projectLabel(state: LabelState) {
    const p = projection([state.label.lon, state.label.lat]);
    state.x = p ? p[0] : Number.NaN;
    state.y = p ? p[1] : Number.NaN;
  }

  function measure(state: LabelState) {
    state.width = state.element.offsetWidth;
    state.height = state.element.offsetHeight;
  }

  /** Recomputes everything that depends on the size of the container. */
  function layout() {
    const rect = container.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    width = rect.width;
    height = rect.height;
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const pad = Math.min(width, height) * FIT_PADDING_RATIO;
    projection = geoConicConformal()
      .parallels(PROJECTION.parallels)
      .rotate(PROJECTION.rotate)
      .center(PROJECTION.center)
      .fitExtent(
        [
          [pad, pad],
          [width - pad, height - pad],
        ],
        land,
      );
    const path = geoPath(projection);
    const toPath = (object: GeoPermissibleObjects) => new Path2D(path(object) ?? '');
    paths = {
      land: toPath(land),
      elevation: elevationBands.map(toPath),
      outline: toPath(outlineLine),
      districtLines: toPath(districtLine),
      provinceLines: toPath(provinceLine),
      controlLine: toPath(controlLine),
      lakes: toPath(geo.lakes),
      riversMajor: toPath(geo.riversMajor),
      riversMinor: toPath(geo.riversMinor),
      roadsMajor: toPath(geo.roadsMajor),
      roadsMinor: toPath(geo.roadsMinor),
    };

    groundKmPerPixel = kmPerPixel(projection.scale());
    zoomLimit = maxZoom(width, height, groundKmPerPixel, MIN_VISIBLE_SPAN_KM);
    const viewport: [[number, number], [number, number]] = [
      [0, 0],
      [width, height],
    ];
    // translateExtent equal to the viewport keeps the country on screen at every zoom.
    zoomBehavior.extent(viewport).translateExtent(viewport).scaleExtent([1, zoomLimit]);
    // Re-apply the current view so it is clamped to the new limits.
    selection.call(zoomBehavior.transform, zoomIdentity.translate(transform.x, transform.y).scale(Math.min(transform.k, zoomLimit)));
    selection.call(zoomBehavior.scaleBy, 1);

    for (const state of [...labels, ...neighbours]) projectLabel(state);
    requestDraw();
  }

  function requestDraw() {
    if (frame || destroyed) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  }

  function draw() {
    if (!paths) return;
    const { k, x, y } = transform;
    const show = (layer: MapLayer) => !hidden.has(layer);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = style.outside;
    ctx.fillRect(0, 0, width, height);

    // Geometry is stored in zoom-1 pixels; pan and zoom only change the transform.
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash([]);
    const stroke = (p: Path2D, color: string, widthPx: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = widthPx / k;
      ctx.stroke(p);
    };

    ctx.fillStyle = style.land;
    ctx.fill(paths.land, 'evenodd');
    if (show('elevation')) {
      // Bands nest, so painting lowest first leaves each elevation range in its own shade.
      const colors = style.elevationBands;
      paths.elevation.forEach((band, i) => {
        ctx.fillStyle = colors[Math.min(i, colors.length - 1)] ?? style.land;
        ctx.fill(band, 'evenodd');
      });
    }
    if (show('roads')) {
      stroke(paths.roadsMinor, style.roadMinor, LINE_WIDTH.roadMinor);
      stroke(paths.roadsMajor, style.roadMajor, LINE_WIDTH.roadMajor);
    }
    if (show('rivers')) {
      stroke(paths.riversMinor, style.river, LINE_WIDTH.riverMinor);
      stroke(paths.riversMajor, style.river, LINE_WIDTH.riverMajor);
    }
    if (show('lakes')) {
      ctx.fillStyle = style.lake;
      ctx.fill(paths.lakes, 'evenodd');
    }
    if (show('districtLines')) stroke(paths.districtLines, style.districtLine, LINE_WIDTH.districtLine);
    if (show('provinceLines')) stroke(paths.provinceLines, style.provinceLine, LINE_WIDTH.provinceLine);
    if (show('controlLine')) {
      ctx.setLineDash([4 / k, 3 / k]);
      stroke(paths.controlLine, style.controlLine, LINE_WIDTH.controlLine);
      ctx.setLineDash([]);
    }
    stroke(paths.outline, style.outline, LINE_WIDTH.outline);

    drawLabels();
    emitView();
  }

  /** An area name is centred on its point; every other name sits above its marker. */
  const labelTop = (state: LabelState, sy: number) =>
    state.label.marker === 'none' ? sy - state.height / 2 : sy - state.height - LABEL_GAP_ABOVE_DOT;

  function drawLabels() {
    const { k, x, y } = transform;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const showNeighbours = !hidden.has('neighbours');
    for (const n of neighbours) {
      const sx = n.x * k + x;
      const sy = n.y * k + y;
      const visible = showNeighbours && Number.isFinite(sx) && sx > -n.width && sx < width + n.width && sy > -n.height && sy < height + n.height;
      n.element.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) n.element.style.transform = `translate(${Math.round(sx - n.width / 2)}px,${Math.round(sy - n.height / 2)}px)`;
    }

    if (hidden.has('labels')) {
      for (const state of labels) state.element.style.visibility = 'hidden';
      lastCounts = { eligible: 0, shown: 0 };
      return;
    }
    const boxes: LabelBox[] = [];
    const eligible: Array<{ state: LabelState; sx: number; sy: number }> = [];
    for (const state of labels) {
      if (state.label.minZoom > k || (state.label.maxZoom ?? Infinity) < k || !Number.isFinite(state.x)) continue;
      const sx = state.x * k + x;
      const sy = state.y * k + y;
      if (sx < -20 || sy < -20 || sx > width + 20 || sy > height + 20) continue;
      eligible.push({ state, sx, sy });
      boxes.push({
        id: state.label.id,
        priority: state.label.priority,
        left: sx - state.width / 2,
        top: labelTop(state, sy),
        width: state.width,
        height: state.height,
      });
    }
    const shown = placeLabels(boxes, { width, height });
    const eligibleIds = new Set(eligible.map((e) => e.state.label.id));
    for (const state of labels) {
      if (!eligibleIds.has(state.label.id)) state.element.style.visibility = 'hidden';
    }
    for (const { state, sx, sy } of eligible) {
      const visible = shown.has(state.label.id);
      state.element.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) {
        state.element.style.transform = `translate(${Math.round(sx - state.width / 2)}px,${Math.round(labelTop(state, sy))}px)`;
      }
      if (state.label.marker === 'none') continue;
      // Every eligible place gets a marker, even when its name does not fit.
      ctx.beginPath();
      if (state.label.marker === 'triangle') {
        const r = visible ? 4.2 : 3;
        ctx.moveTo(sx, sy - r);
        ctx.lineTo(sx + r, sy + r * 0.8);
        ctx.lineTo(sx - r, sy + r * 0.8);
        ctx.closePath();
        ctx.fillStyle = style.mountainMarker;
      } else {
        ctx.arc(sx, sy, visible ? DOT_RADIUS : DOT_RADIUS * 0.7, 0, Math.PI * 2);
        ctx.fillStyle = visible ? style.cityDot : style.provinceLine;
      }
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = style.cityDotRing;
      ctx.stroke();
    }
    lastCounts = { eligible: eligible.length, shown: shown.size };
  }

  function currentView(): MapView {
    return {
      zoom: transform.k,
      maxZoom: zoomLimit,
      visibleSpanKm: (Math.min(width, height) * groundKmPerPixel) / transform.k,
      eligibleLabels: lastCounts.eligible,
      shownLabels: lastCounts.shown,
    };
  }

  function emitView() {
    if (!listeners.size) return;
    const view = currentView();
    for (const listener of listeners) listener(view);
  }

  const resizeObserver = new ResizeObserver(() => layout());
  resizeObserver.observe(container);
  layout();
  for (const n of neighbours) measure(n);

  // Label sizes change once the web font arrives.
  void document.fonts?.ready.then(() => {
    if (destroyed) return;
    for (const state of [...labels, ...neighbours]) measure(state);
    requestDraw();
  });

  return {
    reset() {
      selection.call(zoomBehavior.transform, zoomIdentity);
    },
    setLayerVisible(layer, visible) {
      if (visible) hidden.delete(layer);
      else hidden.add(layer);
      requestDraw();
    },
    setLabels(next) {
      for (const state of labels) state.element.remove();
      labels = next.map((label) => {
        const look =
          label.marker === 'none'
            ? { color: style.areaLabel, size: 17 }
            : label.marker === 'triangle'
              ? { color: style.mountainLabel, size: 13 }
              : { color: style.label, size: 14 };
        const state: LabelState = { label, element: makeLabelElement(label.text, label.color ?? look.color, label.fontSize ?? look.size), width: 0, height: 0, x: 0, y: 0 };
        projectLabel(state);
        return state;
      });
      for (const state of labels) measure(state);
      requestDraw();
    },
    pointAt(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const px = (clientX - rect.left - transform.x) / transform.k;
      const py = (clientY - rect.top - transform.y) / transform.k;
      const lonLat = projection.invert?.([px, py]);
      if (!lonLat || !Number.isFinite(lonLat[0]) || !Number.isFinite(lonLat[1])) return null;
      return { lon: lonLat[0], lat: lonLat[1], inside: geoContains(land as never, lonLat) };
    },
    onViewChange(listener) {
      listeners.add(listener);
      listener(currentView());
      return () => listeners.delete(listener);
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      selection.on('.zoom', null);
      canvas.remove();
      overlay.remove();
    },
  };
}
