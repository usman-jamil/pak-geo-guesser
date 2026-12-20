import { useEffect, useRef, useState } from 'react';
import { loadExploreCard, type ExploreCard, type GameLocation } from '@pkgeo/data';

// The card is a preview of the game's exploration screen, so its own text is Urdu
// even though the rest of the lab is English.
export const PROVINCE_UR: Record<string, string> = {
  punjab: 'پنجاب',
  sindh: 'سندھ',
  'khyber-pakhtunkhwa': 'خیبر پختونخوا',
  balochistan: 'بلوچستان',
  'gilgit-baltistan': 'گلگت بلتستان',
  'azad-kashmir': 'آزاد جموں و کشمیر',
  islamabad: 'اسلام آباد',
};
export const KIND_UR: Record<string, string> = {
  city: 'شہر',
  district: 'ضلع',
  mountain: 'پہاڑ',
  pass: 'درہ',
  glacier: 'گلیشیئر',
  valley: 'وادی',
  lake: 'جھیل',
  dam: 'ڈیم',
  park: 'قومی پارک',
  desert: 'صحرا',
  island: 'جزیرہ',
  fort: 'قلعہ',
  mosque: 'مسجد',
  shrine: 'مزار',
  archaeological: 'آثارِ قدیمہ',
  monument: 'یادگار',
  heritage: 'تاریخی مقام',
};
const NEARBY_KM = 40;
const NEARBY_MAX = 8;

const number = (n: number) => n.toLocaleString('en-US');

function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function factRows(place: GameLocation, card: ExploreCard | null): Array<[string, string]> {
  const rows: Array<[string, string]> = [['صوبہ', PROVINCE_UR[place.province] ?? place.province]];
  const f = card?.facts ?? {};
  if (f.population2023) rows.push(['آبادی (2023)', number(f.population2023)]);
  if (f.areaKm2) rows.push(['رقبہ', `${number(f.areaKm2)} مربع کلومیٹر`]);
  if (f.elevationM !== undefined) rows.push(['سطح سمندر سے بلندی', `${number(f.elevationM)} میٹر`]);
  if (f.lengthKm) rows.push(['لمبائی', `${number(f.lengthKm)} کلومیٹر`]);
  if (f.foundedYear) rows.push(['قیام', String(f.foundedYear)]);
  if (f.heritage) rows.push(['حیثیت', 'محفوظ ثقافتی ورثہ']);
  return rows;
}

interface Props {
  place: GameLocation;
  all: GameLocation[];
  onOpen: (place: GameLocation) => void;
  onClose: () => void;
}

export function PlaceCard({ place, all, onOpen, onClose }: Props) {
  const [card, setCard] = useState<ExploreCard | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setCard(null);
    loadExploreCard(import.meta.env.BASE_URL, place.id)
      .then((c) => {
        if (cancelled) return;
        setCard(c);
        setState('ready');
      })
      .catch(() => !cancelled && setState('failed'));
    body.current?.scrollTo(0, 0);
    return () => {
      cancelled = true;
    };
  }, [place.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const nearby = all
    .filter((l) => l.id !== place.id && l.category !== 'district')
    .map((l) => ({ l, km: distanceKm(place, l) }))
    .filter((x) => x.km <= NEARBY_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, NEARBY_MAX);

  const chars = card?.sections.reduce((n, s) => n + s.paragraphs.reduce((m, p) => m + p.length, 0), 0) ?? 0;

  return (
    <div className="card-backdrop" onClick={onClose}>
      <article className="card" dir="rtl" lang="ur" role="dialog" aria-modal="true" aria-labelledby="card-title" onClick={(e) => e.stopPropagation()}>
        <header className="card-head">
          <div>
            <h2 id="card-title">{place.nameUr}</h2>
            <p className="card-sub">
              <span className="chip">{KIND_UR[place.kind] ?? place.kind}</span>
              <span>{PROVINCE_UR[place.province] ?? place.province}</span>
            </p>
          </div>
          <button type="button" className="card-close" onClick={onClose} aria-label="بند کریں">
            ×
          </button>
        </header>

        <div className="card-body" ref={body}>
          <dl className="card-facts">
            {factRows(place, card).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          {state === 'loading' && <p className="card-note">لوڈ ہو رہا ہے…</p>}
          {state === 'failed' && <p className="card-note">اس مقام کی معلومات لوڈ نہیں ہو سکیں۔</p>}
          {state === 'ready' && card && card.sections.length === 0 && <p className="card-note">اس مقام کی تفصیل ابھی دستیاب نہیں۔</p>}

          {card?.sections.map((section, i) => (
            <section key={i}>
              {section.heading && <h3>{section.heading}</h3>}
              {section.paragraphs.map((p, j) => (
                <p key={j}>{p}</p>
              ))}
            </section>
          ))}

          {nearby.length > 0 && (
            <section>
              <h3>قریبی مقامات</h3>
              <ul className="card-nearby">
                {nearby.map(({ l, km }) => (
                  <li key={l.id}>
                    <button type="button" onClick={() => onOpen(l)}>
                      <span>{l.nameUr}</span>
                      <small>{Math.round(km)} کلومیٹر</small>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {card?.source && (
            <footer className="card-source">
              <p>
                {card.source.kind === 'urwiki' ? 'ماخذ: اردو ویکیپیڈیا' : 'ماخذ: انگریزی ویکیپیڈیا سے مشینی ترجمہ'}
                {' · '}
                <a href={card.source.url} target="_blank" rel="noreferrer noopener">
                  اصل مضمون
                </a>
                {' · '}
                <span dir="ltr">{card.source.licence}</span>
              </p>
              {!card.source.verified && <p className="card-unverified">یہ متن ابھی کسی نے جانچا نہیں۔</p>}
            </footer>
          )}

          {/* Review details for the lab only; the game would not show this line. */}
          <p className="card-debug" dir="ltr" lang="en">
            {place.id} · {place.nameEn} · tier {place.tier} · {chars} characters
          </p>
        </div>
      </article>
    </div>
  );
}
