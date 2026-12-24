// The photo review page: every collected photo with its name, so the owner can
// fill libs/data/sources/photo-review.csv quickly. Open http://localhost:4200/#photos.
//
// `use` decides whether the standard game shows the photo; `photo_mode` decides
// whether it may be asked with no name. Only a person sets them: nothing here
// fills them in. The interface is English because the lab is a development tool.
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadGameLocations, type GameLocation } from '@pkgeo/data';

interface Row {
  id: string;
  file: string;
  use: string;
  photo_mode: string;
  note: string;
}
type Filter = 'all' | 'todo' | 'photo-pool' | 'approved';
/** Photo-only games need this many approved photos (PHOTO_MODE_MIN_POOL in libs/geo-core). */
const PHOTO_MODE_MIN_POOL = 60;
const SAVE_DELAY_MS = 600;

const ANSWERS: Array<{ value: string; label: string }> = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
  { value: '', label: '—' },
];

export function PhotoReview() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [locations, setLocations] = useState<Map<string, GameLocation>>(new Map());
  const [filter, setFilter] = useState<Filter>('todo');
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const timer = useRef(0);

  useEffect(() => {
    Promise.all([fetch('/__photo-review').then((r) => r.json() as Promise<Row[]>), loadGameLocations(import.meta.env.BASE_URL)])
      .then(([review, list]) => {
        setRows(review);
        setLocations(new Map(list.map((l) => [l.id, l])));
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  /** A city is asked by photo alone only in tiers 1 and 2; a place always can be. */
  const inPhotoPool = (row: Row) => {
    const location = locations.get(row.id);
    return !!location && (location.category === 'place' || (location.category === 'city' && location.tier <= 2));
  };

  const change = (id: string, patch: Partial<Row>) => {
    if (!rows) return;
    const next = rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
    setRows(next);
    setStatus('Saving…');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      fetch('/__photo-review', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Photo-Review': '1' }, body: JSON.stringify(next) })
        .then((r) => (r.ok ? setStatus('Saved to libs/data/sources/photo-review.csv. Run `npm run data:locations` to apply.') : setStatus(`Not saved (${r.status})`)))
        .catch(() => setStatus('Not saved: the dev server did not answer'));
    }, SAVE_DELAY_MS);
  };

  const counts = useMemo(() => {
    const list = rows ?? [];
    return {
      total: list.length,
      todo: list.filter((r) => r.use === '' || (inPhotoPool(r) && r.use !== 'no' && r.photo_mode === '')).length,
      hidden: list.filter((r) => r.use === 'no').length,
      approved: list.filter((r) => r.use !== 'no' && r.photo_mode === 'yes' && inPhotoPool(r)).length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, locations]);

  if (error) return <p className="status error">Could not load the review file: {error}. Run `npm run data:photos` first.</p>;
  if (!rows) return <p className="status">Loading photos…</p>;

  const shown = rows.filter((row) => {
    if (filter === 'todo') return row.use === '' || (inPhotoPool(row) && row.use !== 'no' && row.photo_mode === '');
    if (filter === 'photo-pool') return inPhotoPool(row);
    if (filter === 'approved') return row.use !== 'no' && row.photo_mode === 'yes';
    return true;
  });

  return (
    <div className="review">
      <header className="review-bar">
        <h1>Photo review</h1>
        <p>
          {counts.total} photos · {counts.todo} still to review · {counts.hidden} hidden · <strong>{counts.approved}</strong> approved for photo-only games (needs {PHOTO_MODE_MIN_POOL})
        </p>
        <div className="review-filters">
          {(['todo', 'all', 'photo-pool', 'approved'] as Filter[]).map((f) => (
            <button key={f} type="button" className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
              {{ todo: 'To review', all: 'All', 'photo-pool': 'Can be a photo question', approved: 'Approved for photo-only' }[f]}
            </button>
          ))}
          <a href="#" onClick={() => window.setTimeout(() => window.location.reload())}>Back to the map</a>
        </div>
        <p className="review-help">
          <strong>Use</strong>: show this photo beside the name in the standard game. Say no to maps, logos and anything that is not this place. <strong>Photo-only</strong>: the photo may be asked with no name. Say no when a signboard, caption or
          inscription gives the answer away. Empty means not reviewed: the photo is shown with its name, and is not asked alone.
        </p>
        <p className="review-status">{status}</p>
      </header>

      <ul className="review-grid">
        {shown.map((row) => {
          const location = locations.get(row.id);
          const pool = inPhotoPool(row);
          return (
            <li key={row.id} className={row.use === 'no' ? 'hidden-photo' : ''}>
              <a href={`/img/${row.id}.webp`} target="_blank" rel="noreferrer">
                <img src={`/img/${row.id}.webp`} alt="" loading="lazy" />
              </a>
              <div className="review-name">
                <span lang="ur" dir="rtl">{location?.nameUr ?? row.id}</span>
                <small>
                  {location?.nameEn ?? ''} · {location?.kind ?? '?'} · tier {location?.tier ?? '?'}
                </small>
                <small className="review-file">{row.file}</small>
              </div>
              <fieldset>
                <legend>Use</legend>
                {ANSWERS.map((a) => (
                  <label key={a.value}>
                    <input type="radio" name={`use-${row.id}`} checked={row.use === a.value} onChange={() => change(row.id, { use: a.value })} />
                    {a.label}
                  </label>
                ))}
              </fieldset>
              <fieldset disabled={!pool || row.use === 'no'} title={pool ? '' : 'Only places and cities of tiers 1 and 2 are asked by photo alone'}>
                <legend>Photo-only</legend>
                {ANSWERS.map((a) => (
                  <label key={a.value}>
                    <input type="radio" name={`mode-${row.id}`} checked={row.photo_mode === a.value} onChange={() => change(row.id, { photo_mode: a.value })} />
                    {a.label}
                  </label>
                ))}
              </fieldset>
              <input className="review-note" type="text" placeholder="Note" defaultValue={row.note} onBlur={(event) => event.target.value !== row.note && change(row.id, { note: event.target.value })} />
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <p className="status">Nothing in this view.</p>}
    </div>
  );
}
