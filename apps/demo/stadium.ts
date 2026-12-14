import type { Chart, ChartObject, SeatStatus } from '@seatjs/core';

const SEAT_SPACING = 32;
const ROW_SPACING = 32;

/**
 * Generates a realistic multi-tier oval stadium around a central pitch.
 * Defaults to 40 sections × 40 rows × 50 seats = 80,000 seats.
 */
export function makeStadiumChart(sectionsCount = 40, rowsPerSection = 40, seatsPerRow = 50): Chart {
  const lowerCount = sectionsCount > 1 ? Math.ceil(sectionsCount / 2) : sectionsCount;
  const upperCount = sectionsCount - lowerCount;

  const secW = (seatsPerRow - 1) * SEAT_SPACING + 30;
  const secD = (rowsPerSection - 1) * ROW_SPACING + 30;
  const hwFront = Math.round(secW / 2 + 12);
  const hwBack = Math.round(secW / 2 + 48);
  const outline = [
    { x: -hwFront, y: -18 },
    { x: hwFront, y: -18 },
    { x: hwBack, y: secD - 10 },
    { x: -hwBack, y: secD - 10 },
  ];

  const minR = Math.max((lowerCount * (secW + 220)) / (2 * Math.PI), 2200);
  const rxInner = Math.round(minR * 1.15);
  const ryInner = Math.round(minR * 0.88);
  const rxOuter = rxInner + secD + 520;
  const ryOuter = ryInner + secD + 520;

  const rows = Array.from({ length: rowsPerSection }, () => ({ count: seatsPerRow }));
  const objects: ChartObject[] = [
    {
      type: 'shape',
      shape: 'rect',
      label: 'PITCH',
      x: 0,
      y: 0,
      width: Math.round(rxInner * 1.05),
      height: Math.round(ryInner * 0.85),
      fill: '#15803d',
      stroke: '#86efac',
    },
  ];

  const standFor = (theta: number): 'N' | 'E' | 'S' | 'W' => {
    const deg = (((theta * 180) / Math.PI) % 360 + 360) % 360;
    if (deg >= 225 && deg < 315) return 'N';
    if (deg < 45 || deg >= 315) return 'E';
    if (deg >= 45 && deg < 135) return 'S';
    return 'W';
  };

  const addRing = (count: number, rx: number, ry: number, tier: 1 | 2) => {
    const seen: Record<'N' | 'E' | 'S' | 'W', number> = { N: 0, E: 0, S: 0, W: 0 };
    for (let i = 0; i < count; i++) {
      const theta = (i / count) * 2 * Math.PI - Math.PI / 2;
      const stand = standFor(theta);
      const num = tier * 100 + ++seen[stand];
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const category =
        tier === 2 ? 'upper' : Math.abs(cos) < 0.35 ? 'vip' : Math.abs(cos) < 0.7 ? 'club' : 'lower';

      objects.push({
        type: 'section',
        label: `${stand}${num}`,
        category,
        x: Math.round(rx * cos),
        y: Math.round(ry * sin),
        rotation: Math.round(((theta * 180) / Math.PI - 90) * 10) / 10,
        seatSpacing: SEAT_SPACING,
        rowSpacing: ROW_SPACING,
        rowLabelPosition: 'start',
        outline,
        rows,
      });
    }
  };

  addRing(lowerCount, rxInner, ryInner, 1);
  if (upperCount > 0) addRing(upperCount, rxOuter, ryOuter, 2);

  return {
    version: 1,
    name: 'Stadium',
    focalPoint: { x: 0, y: 0 },
    categories: [
      { key: 'vip', label: 'VIP', color: '#b45309' },
      { key: 'club', label: 'Club', color: '#7c3aed' },
      { key: 'lower', label: 'Lower Tier', color: '#1d4ed8' },
      { key: 'upper', label: 'Upper Tier', color: '#047857' },
    ],
    objects,
  };
}

/**
 * Compact 2-floor box-office fixture exercising floors, bookAsWhole table, GA area,
 * and mixed statuses for admin mode & multi-floor demos and e2e tests.
 */
export function makeBoxOfficeFixture(): { chart: Chart; status: Record<string, SeatStatus | number> } {
  const chart: Chart = {
    version: 1,
    name: 'Box Office Hall',
    focalPoint: { x: 0, y: -90 },
    floors: [
      { key: 'ground', label: 'Ground Floor' },
      { key: 'balcony', label: 'Balcony' },
    ],
    categories: [
      { key: 'stalls', label: 'Stalls', color: '#1d4ed8' },
      { key: 'vipTable', label: 'VIP Table', color: '#b45309' },
      { key: 'ga', label: 'Standing', color: '#047857' },
      { key: 'balcony', label: 'Balcony', color: '#7c3aed' },
    ],
    objects: [
      { type: 'shape', shape: 'stage', x: 0, y: -90, width: 320, height: 40 },
      {
        type: 'section',
        label: 'Stalls',
        floor: 'ground',
        category: 'stalls',
        x: 0,
        y: 0,
        rows: [8, 8, 8, 8].map((count) => ({ count })),
      },
      {
        type: 'table',
        label: 'VIP-1',
        floor: 'ground',
        category: 'vipTable',
        x: -240,
        y: 80,
        seats: 6,
        bookAsWhole: true,
      },
      {
        type: 'area',
        label: 'Standing',
        floor: 'ground',
        category: 'ga',
        shape: 'rect',
        x: 240,
        y: 80,
        width: 160,
        height: 110,
        capacity: 50,
      },
      {
        type: 'section',
        label: 'Balcony',
        floor: 'balcony',
        category: 'balcony',
        x: 0,
        y: 20,
        curve: 16,
        rows: [10, 10, 10].map((count) => ({ count })),
      },
    ],
  };

  const status: Record<string, SeatStatus | number> = {
    'Stalls-A-3': 'booked',
    'Stalls-A-4': 'booked',
    'Stalls-B-5': 'held',
    'Balcony-A-2': 'booked',
    'Balcony-B-6': 'held',
    Standing: 35,
  };

  return { chart, status };
}
