export * from './types';
export * from './load';
export * from './search';

import version from './generated/data-version.json';
/**
 * The data version of the location list this build was made with (written by
 * `npm run data:locations`). Challenge links carry it; the game compares it
 * with the version of the list it actually loaded.
 */
export const DATA_VERSION: string = version.dataVersion;
