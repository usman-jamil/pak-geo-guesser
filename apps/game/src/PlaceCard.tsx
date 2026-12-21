import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { loadExploreCard, type ExploreCard, type GameLocation } from '@pkgeo/data';
import { haversineKm, pointInMultiPolygon, type MultiPolygon } from '@pkgeo/geo-core';
import { DISTRICT_PLACES_MAX, NEARBY_KM, NEARBY_MAX, PEEK_FACTS, PHONE_QUERY, SHEET_SWIPE_PX } from './config';
import type { Subject } from './explore-labels';
import { KIND_NAMES, PROVINCE_NAMES, S } from './strings';

interface Props {
  subject: Subject;
  locations: GameLocation[];
  districts: Map<string, MultiPolygon>;
  onOpen(place: GameLocation): void;
  onClose(): void;
}

const number = (n: number) => n.toLocaleString('en-US');

/** The facts table. Every value comes from structured data, never from the prose. */
function factRows(subject: Subject, card: ExploreCard | null, district: GameLocation | null): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  const f = card?.facts ?? {};
  if (subject.type === 'place') {
    rows.push([S.factProvince, PROVINCE_NAMES[subject.place.province] ?? '']);
    if (district) rows.push([S.factDistrict, district.nameUr.replace(/^ضلع\s+/, '')]);
  }
  if (f.population2023) rows.push([S.factPopulation, number(f.population2023)]);
  if (f.areaKm2) rows.push([S.factArea, S.factAreaValue(f.areaKm2)]);
  if (f.elevationM !== undefined) rows.push([S.factElevation, S.factElevationValue(f.elevationM)]);
  if (f.rises) rows.push([S.factRises, f.rises]);
  if (f.ends) rows.push([S.factEnds, f.ends]);
  if (f.from) rows.push([S.factFrom, f.from]);
  if (f.to) rows.push([S.factTo, f.to]);
  if (f.lengthKm) rows.push([S.factLength, S.km(f.lengthKm)]);
  if (f.foundedYear) rows.push([S.factFounded, String(f.foundedYear)]);
  if (f.heritage) rows.push([S.factStatus, S.factHeritage]);
  return rows.filter(([, value]) => value !== '');
}

/** Whether the screen is phone-sized, kept current as the window changes. */
function usePhone(): boolean {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE_QUERY);
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
}

/**
 * The exploration card. On a wide screen it is a dialog. On a phone it is a
 * panel at the bottom of the map: collapsed, it shows the name and a couple of
 * facts and leaves the map free to pan, zoom and tap; expanded, it shows
 * everything. The description comes from Wikipedia and is untrusted, so it is
 * only ever rendered as plain text.
 */
export function PlaceCard({ subject, locations, districts, onOpen, onClose }: Props) {
  const id = subject.type === 'place' ? subject.place.id : subject.line.id;
  const [card, setCard] = useState<ExploreCard | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const body = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const pressedBackdrop = useRef(false);
  const phone = usePhone();
  const [expanded, setExpanded] = useState(false);
  // How far the panel is being dragged down, in pixels.
  const [pull, setPull] = useState(0);
  const drag = useRef<{ pointer: number; y: number } | null>(null);
  const swiped = useRef(false);
  // The dialog and the expanded panel take over the screen; the collapsed panel does not.
  const modal = !phone || expanded;

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setCard(null);
    loadExploreCard(import.meta.env.BASE_URL, id)
      .then((loaded) => {
        if (cancelled) return;
        setCard(loaded);
        setState('ready');
      })
      .catch(() => !cancelled && setState('failed'));
    body.current?.scrollTo(0, 0);
    // Another place starts collapsed, so the map shows where it is.
    setExpanded(false);
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    // Focus moves to the dialog itself, not its close button: the Enter that chose a
    // search result is still held down and would press the button.
    // The collapsed panel leaves the focus where it is: the player is still using the map.
    if (modal) dialog.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (phone && expanded) setExpanded(false);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, modal, phone, expanded]);

  // The panel's header is its handle: a tap switches between collapsed and
  // expanded, a drag up expands, a drag down collapses and then closes.
  const fromCloseButton = (target: EventTarget) => target instanceof Element && target.closest('.place-close') !== null;
  const dragStart = (event: ReactPointerEvent<HTMLElement>) => {
    if (!phone || fromCloseButton(event.target)) return;
    drag.current = { pointer: event.pointerId, y: event.clientY };
    swiped.current = false;
    // Capture keeps the drag going when the finger leaves the header. A pointer
    // that has already ended cannot be captured; the drag then simply ends early.
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* not captured */
    }
  };
  const dragMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (drag.current?.pointer === event.pointerId) setPull(Math.max(0, event.clientY - drag.current.y));
  };
  const dragEnd = (event: ReactPointerEvent<HTMLElement>, cancelled = false) => {
    if (drag.current?.pointer !== event.pointerId) return;
    const moved = event.clientY - drag.current.y;
    drag.current = null;
    setPull(0);
    if (cancelled || Math.abs(moved) < SHEET_SWIPE_PX) return;
    // The click that may follow a drag must not also toggle the panel.
    swiped.current = true;
    if (moved < 0) setExpanded(true);
    else if (expanded) setExpanded(false);
    else onClose();
  };
  const headClick = (event: React.MouseEvent<HTMLElement>) => {
    if (!phone || fromCloseButton(event.target)) return;
    if (swiped.current) swiped.current = false;
    else setExpanded(!expanded);
  };

  const place = subject.type === 'place' ? subject.place : null;

  // A city or place: the district it lies in. A district: the cities and places inside it.
  const { district, related, relatedHeading } = useMemo((): { district: GameLocation | null; related: Array<{ place: GameLocation; km?: number }>; relatedHeading: string } => {
    if (!place) return { district: null, related: [], relatedHeading: '' };
    const others = locations.filter((l) => l.id !== place.id && l.category !== 'district');
    if (place.category === 'district') {
      const shape = place.pcode ? districts.get(place.pcode) : undefined;
      const inside = shape ? others.filter((l) => pointInMultiPolygon(l, shape)) : [];
      // The list is already ordered city, place; the better-known come first.
      inside.sort((a, b) => a.tier - b.tier);
      return { district: null, related: inside.slice(0, DISTRICT_PLACES_MAX).map((l) => ({ place: l })), relatedHeading: S.inDistrict };
    }
    const home = locations.find((l) => l.category === 'district' && l.pcode && districts.has(l.pcode) && pointInMultiPolygon(place, districts.get(l.pcode)!)) ?? null;
    const near = others
      .map((l) => ({ place: l, km: haversineKm(place, l) }))
      .filter((x) => x.km <= NEARBY_KM)
      .sort((a, b) => a.km - b.km)
      .slice(0, NEARBY_MAX);
    return { district: home, related: near, relatedHeading: S.nearby };
  }, [place, locations, districts]);

  const title = place ? place.nameUr : subject.type === 'line' ? subject.line.nameUr : '';
  const kind = place ? (KIND_NAMES[place.kind] ?? '') : subject.type === 'line' && subject.line.kind === 'river' ? S.kindRiver : S.kindMotorway;
  const rows = factRows(subject, card, district);
  // A motorway has facts and no description, so "no description yet" would be wrong for it.
  const expectsText = subject.type === 'place' || subject.line.kind === 'river';

  const facts = (shown: Array<[string, string]>) =>
    shown.length > 0 && (
      <dl className="place-facts">
        {shown.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    );

  const article = (
    <article
      className={phone ? `place sheet ${expanded ? 'expanded' : 'peek'}` : 'place'}
      style={pull ? { transform: `translateY(${pull}px)`, transition: 'none' } : undefined}
      ref={dialog}
      tabIndex={-1}
      role="dialog"
      aria-modal={modal}
      aria-labelledby="place-title"
      onClick={(event) => event.stopPropagation()}
    >
      <header className="place-head" onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={(event) => dragEnd(event, true)} onClick={headClick}>
        {phone && <button type="button" className="place-handle" aria-expanded={expanded} aria-label={expanded ? S.cardCollapse : S.cardExpand} />}
        <div>
          <h2 id="place-title">{title}</h2>
          <p className="place-sub">
            {kind && <span className="place-kind">{kind}</span>}
            {place && <span>{PROVINCE_NAMES[place.province] ?? ''}</span>}
          </p>
        </div>
        <button type="button" className="place-close" onClick={onClose} aria-label={S.close} title={S.close}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z" /></svg>
        </button>
      </header>

      {phone && !expanded ? (
        <div className="place-body">
          {facts(rows.slice(0, PEEK_FACTS))}
          <button type="button" className="place-more" onClick={() => setExpanded(true)}>{S.cardExpand}</button>
        </div>
      ) : (
        <div className="place-body" ref={body}>
          {facts(rows)}

          {state === 'loading' && <p className="place-note">{S.cardLoading}</p>}
          {state === 'failed' && <p className="place-note" role="alert">{S.cardFailed}</p>}
          {state === 'ready' && expectsText && card?.sections.length === 0 && <p className="place-note">{S.cardNoText}</p>}

          {card?.sections.map((section, i) => (
            <section key={i}>
              {section.heading && <h3>{section.heading}</h3>}
              {section.paragraphs.map((paragraph, j) => (
                <p key={j}>{paragraph}</p>
              ))}
            </section>
          ))}

          {related.length > 0 && (
            <section>
              <h3>{relatedHeading}</h3>
              <ul className="place-nearby">
                {related.map(({ place: other, km }) => (
                  <li key={other.id}>
                    <button type="button" onClick={() => onOpen(other)}>
                      <span>{other.nameUr}</span>
                      {km !== undefined && <small>{S.km(Math.round(km))}</small>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {card?.source && (
            <footer className="place-source">
              <p>
                {card.source.kind === 'urwiki' ? S.sourceUrdu : S.sourceTranslated}
                {' · '}
                <a href={card.source.url} target="_blank" rel="noreferrer noopener">{S.sourceArticle}</a>
                {' · '}
                <span className="latin" dir="ltr">{card.source.licence}</span>
              </p>
              {!card.source.verified && <p className="place-unverified">{S.sourceUnverified}</p>}
            </footer>
          )}
        </div>
      )}
    </article>
  );

  // A phone: no backdrop while collapsed, so the map behind stays in use. Expanded,
  // a tap outside the panel collapses it again.
  if (phone) {
    return (
      <>
        {expanded && (
          <div
            className="place-scrim"
            onPointerDown={() => {
              pressedBackdrop.current = true;
            }}
            onClick={() => {
              if (pressedBackdrop.current) setExpanded(false);
              pressedBackdrop.current = false;
            }}
          />
        )}
        {article}
      </>
    );
  }

  return (
    <div
      className="place-backdrop"
      // Closes only for a press that began on the backdrop itself, never for a
      // click that began somewhere else before the card was there.
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedBackdrop.current && event.target === event.currentTarget) onClose();
        pressedBackdrop.current = false;
      }}
    >
      {article}
    </div>
  );
}
