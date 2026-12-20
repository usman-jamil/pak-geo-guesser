import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildSearchIndex,
  loadCities,
  loadDistricts,
  loadGameLocations,
  loadMapTopology,
  loadMountainRanges,
  loadMountains,
  searchLocations,
  SEARCH_MIN_CHARS,
  type City,
  type District,
  type GameLocation,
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
  PLACE_LABEL,
  PLACE_TIER_MIN_ZOOM,
  TAP_TOLERANCE_PX,
} from './lab-config';
import { KIND_UR, PlaceCard, PROVINCE_UR } from './PlaceCard';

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

type Loaded = { topology: MapTopology; cities: City[]; districts: District[]; mountains: Mountain[]; ranges: MountainRange[]; locations: GameLocation[] };

/** Layers that start switched off: district lines are for checking the data, not the default view. */
const INITIALLY_HIDDEN: MapLayer[] = ['districtLines'];

export function App() {
  const [data, setData] = useState<Loaded | null>(null);
  const [progress, setProgress] = useState<{ loaded: number; total: number | null }>({ loaded: 0, total: null });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env.BASE_URL;
    Promise.all([loadMapTopology(base, (loaded, total) => !cancelled && setProgress({ loaded, total })), loadCities(base), loadDistricts(base), loadMountains(base), loadMountainRanges(base), loadGameLocations(base)])
      .then(([topology, cities, districts, mountains, ranges, locations]) => !cancelled && setData({ topology, cities, districts, mountains, ranges, locations }))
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

function Lab({ topology, cities, districts, mountains, ranges, locations }: Loaded) {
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
  const [showPlaces, setShowPlaces] = useState(true);
  const [open, setOpen] = useState<GameLocation | null>(null);
  const [query, setQuery] = useState('');
  const [panelOpen, setPanelOpen] = useState(true);

  // Places the lab did not label before: forts, mosques, lakes, parks and so on.
  const otherPlaces = useMemo(() => {
    const peaks = new Set(mountains.map((m) => m.id));
    return locations.filter((l) => l.category === 'place' && !peaks.has(l.id));
  }, [locations, mountains]);

  // What a click can open: only the kinds of name that are switched on.
  const clickable = useMemo(() => {
    const peaks = new Set(mountains.map((m) => m.id));
    return locations
      .filter((l) => (l.category === 'city' ? showCities : l.category === 'district' ? showDistricts : peaks.has(l.id) ? showMountains : showPlaces))
      .map((l) => ({
        location: l,
        // The zoom at which this entry's name can first appear; a name not yet on the map cannot be clicked.
        minZoom: (l.category === 'city' ? TIER_MIN_ZOOM : l.category === 'district' ? DISTRICT_TIER_MIN_ZOOM : peaks.has(l.id) ? MOUNTAIN_TIER_MIN_ZOOM : PLACE_TIER_MIN_ZOOM)[l.tier],
      }));
  }, [locations, mountains, showCities, showDistricts, showMountains, showPlaces]);

  // The shared search module (libs/data): the same code the game's exploration mode will use.
  const searchIndex = useMemo(() => buildSearchIndex(locations), [locations]);
  const matches = useMemo(() => searchLocations(searchIndex, query).map((m) => m.location), [searchIndex, query]);
  const [matchesOpen, setMatchesOpen] = useState(false);
  const [active, setActive] = useState(0);
  const searchBox = useRef<HTMLInputElement>(null);

  /** Picking a search result: bring the place into view, pin it and open its card. */
  const choose = (place: GameLocation) => {
    map.current?.focus({ points: [{ lon: place.lon, lat: place.lat }] });
    map.current?.setMarks({ guess: { lon: place.lon, lat: place.lat } });
    setOpen(place);
    setMatchesOpen(false);
  };

  // "/" jumps to the search box from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (e.key !== '/' || target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;
      e.preventDefault();
      setPanelOpen(true);
      // The box is hidden while the panel is closed; wait for it to appear.
      requestAnimationFrame(() => searchBox.current?.focus());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const closeCard = useCallback(() => setOpen(null), []);

  /** The named place within a few pixels of a point on the map, or null. */
  const placeAt = (point: MapPoint): GameLocation | null => {
    const size = host.current ? Math.min(host.current.clientWidth, host.current.clientHeight) : 0;
    if (!size || !view) return null;
    const rad = Math.PI / 180;
    // The name is drawn beside its point, so the tolerance is generous; where
    // several places are in reach, the better-known one (lower tier) wins.
    const reachKm = (TAP_TOLERANCE_PX * view.visibleSpanKm) / size;
    let best: GameLocation | null = null;
    let bestScore = Infinity;
    for (const { location: l, minZoom } of clickable) {
      if (minZoom > view.zoom) continue;
      const dy = (l.lat - point.lat) * 111.2;
      const dx = (l.lon - point.lon) * 111.2 * Math.cos(point.lat * rad);
      const km = Math.hypot(dx, dy);
      if (km > reachKm) continue;
      const score = l.tier + km / reachKm;
      if (score < bestScore) {
        best = l;
        bestScore = score;
      }
    }
    return best;
  };
  const placeAtRef = useRef(placeAt);
  placeAtRef.current = placeAt;
  const [overPlace, setOverPlace] = useState(false);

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
    const placeLabels: MapLabel[] = otherPlaces
      .filter(() => showPlaces)
      .map((p) => ({
        id: p.id,
        lon: p.lon,
        lat: p.lat,
        text: english ? (p.nameEn ?? p.nameUr) : p.nameUr,
        // Other places yield to cities and peaks of their tier.
        priority: p.tier * 1e9 + 6e8,
        minZoom: PLACE_TIER_MIN_ZOOM[p.tier],
        ...PLACE_LABEL,
      }));
    return [...cityLabels, ...rangeLabels, ...mountainLabels, ...placeLabels, ...districtLabels];
  }, [cities, districts, mountains, ranges, otherPlaces, english, showCities, showMountains, showRanges, showDistricts, showPlaces]);

  useEffect(() => {
    if (!host.current) return;
    const instance = createPakistanMap(host.current, topology, { fontFamily: LABEL_FONT_FAMILY, hiddenLayers: INITIALLY_HIDDEN });
    map.current = instance;
    const stop = instance.onViewChange(setView);
    // A click opens the named place under it, if there is one.
    const stopTap = instance.onTap((point) => {
      const place = placeAtRef.current(point);
      if (place) setOpen(place);
    });
    return () => {
      stop();
      stopTap();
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
        className={overPlace ? 'lab-map lab-map-over-place' : 'lab-map'}
        ref={host}
        onPointerMove={(e) => {
          const point = map.current?.pointAt(e.clientX, e.clientY) ?? null;
          setCursor(point);
          // While a button is held the map is being dragged; leave its own cursor alone.
          setOverPlace(e.buttons === 0 && point !== null && placeAt(point) !== null);
        }}
        onPointerLeave={() => {
          setCursor(null);
          setOverPlace(false);
        }}
      />
      <aside className={panelOpen ? 'lab-panel' : 'lab-panel lab-panel-closed'}>
        <h1>
          Map lab
          <button type="button" className="lab-panel-toggle" onClick={() => setPanelOpen(!panelOpen)}>
            {panelOpen ? 'Hide' : 'Show'}
          </button>
        </h1>
        <div className="lab-panel-body">
        <input
          ref={searchBox}
          className="lab-search"
          type="search"
          dir="auto"
          role="combobox"
          aria-expanded={matchesOpen && matches.length > 0}
          aria-controls="lab-matches"
          aria-activedescendant={matchesOpen && matches[active] ? `lab-match-${matches[active].id}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Find a place, English or Urdu  ( / )"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setMatchesOpen(true);
          }}
          onFocus={() => setMatchesOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              if (!matches.length) return;
              setMatchesOpen(true);
              setActive((active + (e.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length);
            } else if (e.key === 'Enter') {
              const place = matchesOpen ? matches[active] : undefined;
              if (place) choose(place);
            } else if (e.key === 'Escape') {
              // Escape closes the list, or the card, and keeps the text; pressed again, the browser clears the box.
              if ((matchesOpen && matches.length) || open) e.preventDefault();
              setMatchesOpen(false);
            }
          }}
        />
        {matchesOpen && matches.length > 0 && (
          <ul className="lab-matches" id="lab-matches" role="listbox">
            {matches.map((l, i) => (
              <li key={l.id} id={`lab-match-${l.id}`} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className={i === active ? 'lab-match-active' : undefined}
                  // Keep the focus in the box, so typing can go on after a pick.
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(l)}
                >
                  <span lang="ur" dir="rtl">
                    {l.nameUr}
                    <em>{KIND_UR[l.kind] ?? l.kind}{l.showProvince ? ` · ${PROVINCE_UR[l.province] ?? l.province}` : ''}</em>
                  </span>
                  {/* English is shown here only because the lab is a development tool. */}
                  <small>{l.nameEn} · tier {l.tier}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {matchesOpen && matches.length === 0 && query.trim().length >= SEARCH_MIN_CHARS && <p className="lab-no-match">No place matches.</p>}
        <hr />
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
          <input type="checkbox" checked={showPlaces} onChange={(e) => setShowPlaces(e.target.checked)} />
          Other places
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
        <button
          type="button"
          onClick={() => {
            map.current?.reset();
            map.current?.setMarks(null);
          }}
        >
          Reset view
        </button>
        <p className="lab-hint">Click a name on the map to open its card, or search: arrow keys and Enter choose a result.</p>
        </div>
      </aside>
      {open && <PlaceCard place={open} all={locations} onOpen={setOpen} onClose={closeCard} />}
    </div>
  );
}
