import type { SeatStatus } from './seatmap';

/**
 * Every piece of text the map shows or announces. English by default; override any subset with
 * the `strings` option, or pass a whole locale (`@seatjs/core/locales/ne`).
 *
 * Entries that mix in values are functions, so a translation owns word order and plurals.
 */
export interface SeatStrings {
  /** Accessible name of the map. */
  map: string;
  /** Text on a stage shape that has no label of its own. */
  stage: string;
  zoomIn: string;
  zoomOut: string;
  resetZoom: string;
  controls: string;
  fullscreen: string;
  exitFullscreen: string;
  /** Shown while seats are too small to tap; a tap then zooms instead of picking. */
  zoomHint: (touch: boolean) => string;
  /** Short seat name for the tooltip and announcements: "A12", "North A12", "T3 2". */
  seatName: (seat: { section?: string; row?: string; table?: string; label: string }) => string;
  /** Screen-reader name of a row's group of seats. */
  row: (label: string, section?: string) => string;
  /** Screen-reader label: the name, then category, price, status and flags. */
  seatAria: (name: string, details: string[]) => string;
  /** Status words; an empty string adds nothing to the label. */
  status: Record<SeatStatus, string>;
  accessible: string;
  companion: string;
  restrictedView: string;
  /** Wraps an `Intl`-formatted amount, e.g. `(n) => 'Rs ' + n`. */
  price: (amount: string) => string;
  /** Lowest of several ticket-type prices. */
  priceFrom: (price: string) => string;
  /** Toast when a pick would pass `maxSelected`; `category` is the category's label for a per-category cap. */
  limit: (max: number, category?: string) => string;
  /** Toast when `setStatus` drops picked seats someone else took; `seats` is their names, joined. */
  taken: (seats: string) => string;
  /** Polite announcement after a pick: "A5 selected, 3 of 10". */
  announce: (seat: string, selected: boolean, count: number, max?: number) => string;
  /** Text for rule issues, by `Issue.message` (`issues.<key>`). */
  issues: { maxSelected: string; maxPerCategory: string; orphan: string };
  /** Legend status key toggle label and available label. */
  key: string;
  available: string;
  /** Popover / ticket-type sheet strings. */
  addSeat: string;
  removeSeatAction: string;
  chooseTicketType: string;
  close: string;
  takenSeat: (seat: string, status: string) => string;
  /** Cart summary strings. */
  continue: string;
  removeSeat: (seat: string) => string;
  seatsCount: (n: number) => string;
  subtotal: string;
  total: string;
  emptyCart: string;
  /** Section overview LOD & GA area strings. */
  availableCount: (n: number) => string;
  soldOut: string;
  overview: string;
  areaSelected: (label: string, qty: number) => string;
  /** Admin toolbar, floor switcher and minimap strings. */
  lasso: string;
  selectSection: string;
  clearSelection: string;
  floorsLabel: string;
  minimapLabel: string;
  /** 3D view toggle and its controls. */
  view3d: string;
  tiltMore: string;
  tiltLess: string;
  rotateView: string;
  resetView: string;
}

export const en: SeatStrings = {
  map: 'Seat map',
  stage: 'STAGE',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  resetZoom: 'Reset zoom',
  controls: 'Map controls',
  fullscreen: 'Full screen',
  exitFullscreen: 'Exit full screen',
  zoomHint: (touch) => `${touch ? 'Tap' : 'Click'} an area to zoom in`,
  seatName: (s) => [s.section, s.table, `${s.row ?? ''}${s.label}`].filter(Boolean).join(' '),
  row: (label, section) => (section ? `${section}, row ${label}` : `Row ${label}`),
  seatAria: (name, details) => [`Seat ${name}`, ...details].join(', '),
  status: {
    available: '',
    selected: 'selected',
    heldByMe: 'held for you',
    held: 'on hold',
    booked: 'booked',
    notForSale: 'not for sale',
    hidden: '',
  },
  accessible: 'wheelchair accessible',
  companion: 'companion seat',
  restrictedView: 'restricted view',
  price: (amount) => amount,
  priceFrom: (price) => `from ${price}`,
  limit: (max, category) => `You can pick up to ${max}${category ? ` ${category}` : ''} seat${max === 1 ? '' : 's'}.`,
  taken: (seats) => `${seats} was just taken by someone else.`,
  announce: (seat, selected, count, max) => `${seat} ${selected ? 'selected' : 'removed'}, ${max ? `${count} of ${max}` : `${count} in total`}`,
  issues: {
    maxSelected: 'Too many seats picked.',
    maxPerCategory: 'Too many seats picked in one category.',
    orphan: 'Please don’t leave a single empty seat on its own.',
  },
  key: 'Key',
  available: 'Available',
  addSeat: 'Add seat',
  removeSeatAction: 'Remove seat',
  chooseTicketType: 'Ticket type',
  close: 'Close',
  takenSeat: (seat, status) => `${seat} is ${status}`,
  continue: 'Continue',
  removeSeat: (seat) => `Remove ${seat}`,
  seatsCount: (n) => `${n} seat${n === 1 ? '' : 's'}`,
  subtotal: 'Subtotal',
  total: 'Total',
  emptyCart: 'No seats selected',
  availableCount: (n) => `${n} available`,
  soldOut: 'Sold out',
  overview: 'Overview',
  areaSelected: (label, qty) => `${label}: ${qty} selected`,
  lasso: 'Lasso',
  selectSection: 'Select section',
  clearSelection: 'Clear',
  floorsLabel: 'Floors',
  minimapLabel: 'Map overview',
  view3d: '3D view',
  tiltMore: 'Tilt more',
  tiltLess: 'Tilt less',
  rotateView: 'Rotate',
  resetView: 'Reset 3D view',
};
