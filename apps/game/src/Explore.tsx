import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildSearchIndex, searchLocations, SEARCH_MIN_CHARS, type GameLocation, type LineName, type MapTopology, type MountainRange } from '@pkgeo/data';
import type { MultiPolygon } from '@pkgeo/geo-core';
import { createPakistanMap, tapTargetAt, type MapPoint, type MapView, type PakistanMap } from '@pkgeo/map';
import { EXPLORE_PADDING, FONT_FAMILY, GHOST_CLICK_MS, LINE_TAP_TOLERANCE_PX, PEEK_HEIGHT_PX, PHONE_QUERY } from './config';
import { exploreLabels, exploreTargets, type Subject } from './explore-labels';
import { PlaceCard } from './PlaceCard';
import { KIND_NAMES, PROVINCE_NAMES, S } from './strings';
import iconUrl from './assets/icon.svg';

interface Props {
  topology: MapTopology;
  locations: GameLocation[];
  lineNames: LineName[];
  ranges: MountainRange[];
  districts: Map<string, MultiPolygon>;
  onBack(): void;
}

/** The map space the interface covers: the search bar, and on a phone the card's collapsed panel. */
const freeSpace = () => (window.matchMedia(PHONE_QUERY).matches ? { ...EXPLORE_PADDING, bottom: PEEK_HEIGHT_PX } : EXPLORE_PADDING);

/**
 * Exploration mode: the map with names, a search over every place, and a card
 * for whatever the player taps. Nothing here is scored.
 */
export function Explore({ topology, locations, lineNames, ranges, districts, onBack }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<PakistanMap | null>(null);
  const [view, setView] = useState<MapView | null>(null);
  const [showDistricts, setShowDistricts] = useState(false);
  const [open, setOpen] = useState<Subject | null>(null);
  const [overName, setOverName] = useState(false);
  const [query, setQuery] = useState('');
  const [resultsOpen, setResultsOpen] = useState(false);
  const [active, setActive] = useState(0);

  const labels = useMemo(() => exploreLabels(locations, ranges, lineNames, { showDistricts }), [locations, ranges, lineNames, showDistricts]);
  const targets = useMemo(() => exploreTargets(locations, lineNames, { showDistricts }), [locations, lineNames, showDistricts]);

  const lineTargets = useMemo(() => targets.filter((target) => target.item.type === 'line'), [targets]);

  // English is matched by the search but never shown: results are Urdu only.
  const index = useMemo(() => buildSearchIndex(locations), [locations]);
  const results = useMemo(() => searchLocations(index, query).map((match) => match.location), [index, query]);

  const subjectAt = (point: MapPoint): Subject | null => {
    const size = host.current ? Math.min(host.current.clientWidth, host.current.clientHeight) : 0;
    if (!view) return null;
    // A tap right on a river or motorway name means the line, even beside a big city;
    // anything looser goes to the best-known place in reach.
    return tapTargetAt(point, lineTargets, view, size, LINE_TAP_TOLERANCE_PX) ?? tapTargetAt(point, targets, view, size);
  };
  const subjectAtRef = useRef(subjectAt);
  subjectAtRef.current = subjectAt;

  /** Brings a place into view, pins it and opens its card. */
  const openPlace = useCallback((place: GameLocation) => {
    map.current?.focus({ points: [place], padding: freeSpace() });
    map.current?.setMarks({ guess: { lon: place.lon, lat: place.lat } });
    setOpen({ type: 'place', place });
    setResultsOpen(false);
  }, []);
  const closeCard = useCallback(() => setOpen(null), []);

  useEffect(() => {
    if (!host.current) return;
    const instance = createPakistanMap(host.current, topology, { fontFamily: FONT_FAMILY, hiddenLayers: ['districtLines'] });
    map.current = instance;
    const stopView = instance.onViewChange(setView);
    const stopTap = instance.onTap((point) => {
      const subject = subjectAtRef.current(point);
      setResultsOpen(false);
      if (!subject) return;
      instance.setMarks(subject.type === 'place' ? { guess: { lon: subject.place.lon, lat: subject.place.lat } } : null);
      setOpen(subject);
      // On a phone the card's panel covers the bottom of the map: slide the tapped
      // spot out from under it, at the same zoom.
      if (window.matchMedia(PHONE_QUERY).matches) instance.reveal(subject.type === 'place' ? subject.place : point, freeSpace());
      // The map reports a tap when the finger lifts. A touch screen then sends a
      // click to whatever is under the finger by that time, which is the card
      // that just opened: its backdrop, its close button or a nearby-place
      // button. That click would close or replace the card at once, so it is
      // dropped.
      const dropClick = (event: MouseEvent) => {
        event.stopPropagation();
        event.preventDefault();
      };
      window.addEventListener('click', dropClick, { capture: true, once: true });
      window.setTimeout(() => window.removeEventListener('click', dropClick, { capture: true }), GHOST_CLICK_MS);
    });
    return () => {
      stopView();
      stopTap();
      instance.destroy();
      map.current = null;
    };
  }, [topology]);

  useEffect(() => {
    map.current?.setLabels(labels);
  }, [labels, topology]);

  useEffect(() => {
    map.current?.setLayerVisible('districtLines', showDistricts);
  }, [showDistricts, topology]);

  const reset = () => {
    map.current?.reset();
    map.current?.setMarks(null);
  };

  const listOpen = resultsOpen && results.length > 0;

  return (
    <div className="play explore">
      <div
        className={overName ? 'map over-name' : 'map'}
        ref={host}
        onPointerMove={(event) => {
          // A finger has no hover, and while a button is held the map is being dragged.
          if (event.pointerType !== 'mouse') return;
          const point = map.current?.pointAt(event.clientX, event.clientY) ?? null;
          setOverName(event.buttons === 0 && point !== null && subjectAt(point) !== null);
        }}
        onPointerLeave={() => setOverName(false)}
      />

      <img className="brand-corner" src={iconUrl} alt={S.name} width="40" height="40" />

      <div className="search">
        <input
          type="search"
          role="combobox"
          aria-label={S.searchLabel}
          aria-expanded={listOpen}
          aria-controls="search-results"
          aria-activedescendant={listOpen && results[active] ? `search-result-${results[active].id}` : undefined}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          dir="auto"
          placeholder={S.searchPlaceholder}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setResultsOpen(true);
          }}
          onFocus={() => setResultsOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (!results.length) return;
              setResultsOpen(true);
              setActive((active + (event.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length);
            } else if (event.key === 'Enter') {
              const place = resultsOpen ? results[active] : undefined;
              if (place) {
                openPlace(place);
                event.currentTarget.blur();
              }
            } else if (event.key === 'Escape') {
              // Escape closes the list and keeps the text; pressed again, the browser clears the box.
              if (listOpen) event.preventDefault();
              setResultsOpen(false);
            }
          }}
        />
        {listOpen && (
          <ul id="search-results" role="listbox" aria-label={S.searchLabel}>
            {results.map((place, i) => (
              <li key={place.id} id={`search-result-${place.id}`} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  className={i === active ? 'active' : undefined}
                  tabIndex={-1}
                  // Keep the keyboard where it is until the choice is made.
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => openPlace(place)}
                >
                  <span>{place.nameUr}</span>
                  <small>
                    {KIND_NAMES[place.kind] ?? ''}
                    {place.showProvince ? ` · ${PROVINCE_NAMES[place.province] ?? ''}` : ''}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {resultsOpen && results.length === 0 && query.trim().length >= SEARCH_MIN_CHARS && <p className="search-none" role="status">{S.searchNone}</p>}
      </div>

      <div className="tools">
        <button type="button" className="tool" aria-label={S.back} title={S.back} onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 4 12l7 7 1.4-1.4L7.8 13H20v-2H7.8l4.6-4.6L11 5Z" /></svg>
        </button>
        <button type="button" className="tool" aria-label={S.resetView} title={S.resetView} onClick={reset}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5v2H6v3H4Zm11-5h5v5h-2V6h-3V4ZM4 15h2v3h3v2H4v-5Zm14 3v-3h2v5h-5v-2h3Z" /></svg>
        </button>
        <button type="button" className={showDistricts ? 'tool text on' : 'tool text'} aria-pressed={showDistricts} onClick={() => setShowDistricts(!showDistricts)}>
          {S.districts}
        </button>
      </div>

      {open && <PlaceCard subject={open} locations={locations} districts={districts} onOpen={openPlace} onClose={closeCard} />}
    </div>
  );
}
