// The UMD build's entry: the package, plus `SeatJS.rules` and `SeatJS.ne`, which ESM users import
// from subpaths. Rules already ride along (SeatMap loads them lazily, and UMD inlines that).
export * from './index';
export * as rules from './rules';
export { ne } from './locales/ne';
