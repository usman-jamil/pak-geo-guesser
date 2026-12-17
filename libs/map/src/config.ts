/** Every tunable of the map lives here: zoom limits, projection, colours, label positions. */

/** The shorter side of the viewport never shows less ground than this. Sets the maximum zoom. */
export const MIN_VISIBLE_SPAN_KM = 50;

/** Share of the viewport left empty around the country at minimum zoom. */
export const FIT_PADDING_RATIO = 0.04;

export const EARTH_RADIUS_KM = 6371.0088;

/** Conic conformal projection centred on Pakistan. */
export const PROJECTION = {
  parallels: [26, 35] as [number, number],
  rotate: [-70, 0] as [number, number],
  center: [0, 30] as [number, number],
};

export interface MapStyle {
  outside: string;
  land: string;
  /**
   * One colour per elevation band, lowest band first: light green rising to dark
   * green. Each band is painted over the one below it. If the data has more bands
   * than colours, the last colour is reused.
   */
  elevationBands: string[];
  lake: string;
  river: string;
  roadMajor: string;
  roadMinor: string;
  districtLine: string;
  provinceLine: string;
  controlLine: string;
  outline: string;
  mountainMarker: string;
  mountainLabel: string;
  /** Names of large areas such as mountain ranges. */
  areaLabel: string;
  cityDot: string;
  /** The player's pin. */
  pin: string;
  /** The real location shown after an answer: outline and translucent fill. */
  answer: string;
  answerFill: string;
  /** The line from the pin to the real location. */
  answerLine: string;
  cityDotRing: string;
  label: string;
  labelHalo: string;
  neighbourLabel: string;
}

export const DEFAULT_STYLE: MapStyle = {
  outside: '#dfe7ea',
  land: '#f6f1e4',
  elevationBands: ['#e7f0d8', '#d5e6c0', '#bfd8a6', '#a5c78b', '#88b272'],
  lake: '#9fcbe6',
  river: '#7fb6dc',
  roadMajor: '#c98b5e',
  roadMinor: '#dcc3a4',
  districtLine: '#b3ad9d',
  provinceLine: '#8d8778',
  controlLine: '#b0534a',
  outline: '#3f3a33',
  mountainMarker: '#6b4a2b',
  mountainLabel: '#5a3d22',
  areaLabel: '#3f5f36',
  cityDot: '#2b2b2b',
  pin: '#c0392b',
  answer: '#17703f',
  answerFill: 'rgba(23, 112, 63, 0.22)',
  answerLine: '#3f3a33',
  cityDotRing: '#ffffff',
  label: '#1e1e1e',
  labelHalo: '#f6f1e4',
  neighbourLabel: '#7d8a90',
};

/** Line widths in CSS pixels. They stay constant on screen at every zoom. */
export const LINE_WIDTH = {
  outline: 1.6,
  districtLine: 0.6,
  provinceLine: 1,
  controlLine: 1,
  riverMajor: 1.8,
  riverMinor: 1.1,
  roadMajor: 1.3,
  roadMinor: 0.7,
};

/** Rivers with a rank at or below this are drawn thicker. */
export const RIVER_MAJOR_MAX_RANK = 6;

/** The only names the game map shows (hard rule 3). Positions are just outside the border. */
export const NEIGHBOUR_LABELS: ReadonlyArray<{ text: string; lon: number; lat: number }> = [
  { text: 'ایران', lon: 61.5, lat: 27.5 },
  { text: 'افغانستان', lon: 66.3, lat: 32.6 },
  { text: 'چین', lon: 78.2, lat: 36.8 },
  { text: 'بھارت', lon: 74.6, lat: 27.4 },
];
