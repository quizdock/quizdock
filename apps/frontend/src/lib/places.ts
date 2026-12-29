/** Where a quiz can be found: shared with the hosts, on the home page, in each store. */
export const PLACES = ['hosts', 'home', 'local', 'community'] as const;
export type Place = (typeof PLACES)[number];
export type Places = Record<Place, boolean>;
export const isStore = (place: Place) => place === 'local' || place === 'community';
