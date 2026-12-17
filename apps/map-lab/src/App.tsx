import { useEffect, useMemo, useRef, useState } from 'react';
import {
  loadCities,
  loadDistricts,
  loadMapTopology,
  loadMountainRanges,
  loadMountains,
  type City,
  type District,
  type MapTopology,
  type Mountain,
  type MountainRange,
} from '@pkgeo/data';
import { createPakistanMap, type MapLabel, type MapLayer, type MapPoint, type MapView, type PakistanMap } from '@pkgeo/map';
import {
  DISTRICT_LABEL,
  DISTRICT_TIER_MIN_ZOOM,
  LABEL_FONT_FAMILY,
  MOUNTAIN_TIER_MIN_ZOOM, 
  RANGE_MAX_ZOOM,
  RANGE_TIER_MIN_ZOOM,
  TIER_MIN_ZOOM,
} from './lab-config';

const LAYERS: Array<{ id: MapLayer; name: string }> = [
  { id: 'labels', name: 'Place names' },
  { id: 'neighbours', name: 'Neighbour names' },
  { id: 'provinceLines', name: 'Province lines' },
  { id: 'districtLines', name: 'District lines' },
  { id: 'controlLine', name: 'Line of Control' },
  { id: 'elevation', name: 'Elevation bands' },
  { id: 'rivers', name: 'Rivers' },
  { id: 'lakes', name: 'Lakes' },
  { id: 'roads', name: 'Roads' },
];

type Loaded = { topology: MapTopology; cities: City[]; districts: District[]; mountains: Mountain[]; ranges: MountainRange[] };

/** Layers that start switched off: district lines are for checking the data, not the default view. */
const INITIALLY_HIDDEN: MapLayer[] = ['districtLines'];

export function App() {
  const [data, setData] = useState<Loaded | null>(null);
  const [progress, setProgress] = useState<{ loaded: number; total: number | null }>({ loaded: 0, total: null });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env.BASE_URL;
    Promise.all([loadMapTopology(base, (loaded, total) => !cancelled && setProgress({ loaded, total })), loadCities(base), loadDistricts(base), loadMountains(base), loadMountainRanges(base)])
      .then(([topology, cities, districts, mountains, ranges]) => !cancelled && setData({ topology, cities, districts, mountains, ranges }))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <div className="lab-loading lab-error">{error}</div>;
  if (!data) {
    return (
      <div className="lab-loading">
        <div>Loading map data</div>
        <progress value={progress.total ? progress.loaded : undefined} max={progress.total ?? undefined} />
      </div>
    );
  }
  return <Lab {...data} />;
}

function Lab({ topology, cities, districts, mountains, ranges }: Loaded) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<PakistanMap | null>(null);
  const [view, setView] = useState<MapView | null>(null);
  const [cursor, setCursor] = useState<MapPoint | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<MapLayer>>(new Set(INITIALLY_HIDDEN));
  const [english, setEnglish] = useState(false);
  const [showCities, setShowCities] = useState(true);
  const [showMountains, setShowMountains] = useState(true);
  const [showRanges, setShowRanges] = useState(true);
  const [showDistricts, setShowDistricts] = useState(false);

  const labels = useMemo<MapLabel[]>(() => {
    const cityLabels: MapLabel[] = cities
      .filter(() => showCities)
      .map((c) => ({
        id: c.id,
        lon: c.lon,
        lat: c.lat,
        text: english ? c.nameEn : c.nameUr,
        // Tier first, then population: Karachi beats a small tier-1 city.
        priority: c.tier * 1e9 - (c.population ?? 0),
        minZoom: TIER_MIN_ZOOM[c.tier],
      }));
    const mountainLabels: MapLabel[] = mountains
      .filter(() => showMountains)
      .map((m) => ({
        id: m.id,
        lon: m.lon,
        lat: m.lat,
        text: english ? m.nameEn : m.nameUr,
        // Within a tier a peak yields to a city, then better-known peaks come first.
        priority: m.tier * 1e9 + 5e8 - m.sitelinks,
        minZoom: MOUNTAIN_TIER_MIN_ZOOM[m.tier],
        marker: 'triangle',
      }));
    const rangeLabels: MapLabel[] = ranges
      .filter(() => showRanges)
      .map((r) => ({
        id: r.id,
        lon: r.lon,
        lat: r.lat,
        text: english ? r.nameEn : r.nameUr,
        // A range name yields to a city of its tier but comes before a single peak.
        priority: r.tier * 1e9 + 2e8,
        minZoom: RANGE_TIER_MIN_ZOOM[r.tier],
        maxZoom: RANGE_MAX_ZOOM,
        marker: 'none',
      }));
    const districtLabels: MapLabel[] = districts
      .filter(() => showDistricts)
      .map((d) => ({
        id: d.id,
        lon: d.lon,
        lat: d.lat,
        text: english ? d.nameEn : d.nameUr,
        // District names give way to everything else.
        priority: d.tier * 1e9 + 8e8,
        minZoom: DISTRICT_TIER_MIN_ZOOM[d.tier],
        marker: 'none',
        ...DISTRICT_LABEL,
      }));
    return [...cityLabels, ...rangeLabels, ...mountainLabels, ...districtLabels];
  }, [cities, districts, mountains, ranges, english, showCities, showMountains, showRanges, showDistricts]);

  useEffect(() => {
    if (!host.current) return;
    const instance = createPakistanMap(host.current, topology, { fontFamily: LABEL_FONT_FAMILY, hiddenLayers: INITIALLY_HIDDEN });
    map.current = instance;
    const stop = instance.onViewChange(setView);
    return () => {
      stop();
      instance.destroy();
      map.current = null;
    };
  }, [topology]);

  useEffect(() => {
    map.current?.setLabels(labels);
  }, [labels, topology]);

  const toggle = (layer: MapLayer, visible: boolean) => {
    map.current?.setLayerVisible(layer, visible);
    setHidden((previous) => {
      const next = new Set(previous);
      if (visible) next.delete(layer);
      else next.add(layer);
      return next;
    });
  };

  return (
    <div className="lab">
      <div
        className="lab-map"
        ref={host}
        onPointerMove={(e) => setCursor(map.current?.pointAt(e.clientX, e.clientY) ?? null)}
        onPointerLeave={() => setCursor(null)}
      />
      <aside className="lab-panel">
        <h1>Map lab</h1>
        {LAYERS.map((layer) => (
          <label key={layer.id}>
            <input type="checkbox" checked={!hidden.has(layer.id)} onChange={(e) => toggle(layer.id, e.target.checked)} />
            {layer.name}
          </label>
        ))}
        <hr />
        <label>
          <input type="checkbox" checked={showCities} onChange={(e) => setShowCities(e.target.checked)} />
          Cities
        </label>
        <label>
          <input type="checkbox" checked={showMountains} onChange={(e) => setShowMountains(e.target.checked)} />
          Mountain peaks
        </label>
        <label>
          <input type="checkbox" checked={showRanges} onChange={(e) => setShowRanges(e.target.checked)} />
          Mountain ranges
        </label>
        <label>
          <input type="checkbox" checked={showDistricts} onChange={(e) => setShowDistricts(e.target.checked)} />
          Districts
        </label>
        <label>
          <input type="checkbox" checked={english} onChange={(e) => setEnglish(e.target.checked)} />
          English names
        </label>
        <hr />
        <dl>
          <dt>Zoom</dt>
          <dd>{view ? `${view.zoom.toFixed(2)}x of ${view.maxZoom.toFixed(1)}x` : ''}</dd>
          <dt>View spans</dt>
          <dd>{view ? `${Math.round(view.visibleSpanKm)} km` : ''}</dd>
          <dt>Names shown</dt>
          <dd>{view ? `${view.shownLabels} of ${view.eligibleLabels}` : ''}</dd>
          <dt>Cursor</dt>
          <dd>{cursor ? `${cursor.lat.toFixed(3)}, ${cursor.lon.toFixed(3)}${cursor.inside ? '' : ' (outside)'}` : ''}</dd>
        </dl>
        <button type="button" onClick={() => map.current?.reset()}>
          Reset view
        </button>
      </aside>
    </div>
  );
}
