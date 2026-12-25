import type { SeatMap, View3dOptions } from '../seatmap';

const CSS = `
.seatjs-view3d{position:absolute;inset-block-end:8px;inset-inline-end:8px;display:flex;flex-direction:row-reverse;gap:4px}
.seatjs-view3d button{display:grid;place-items:center;inline-size:32px;block-size:32px;padding:0;border:1px solid var(--seatjs-control-border,light-dark(#cbd5e1,#475569));border-radius:6px;background:var(--seatjs-control-bg,light-dark(#fff,#1e293b));color:var(--seatjs-control-text,light-dark(#0f172a,#f8fafc));font:600 12px/1 inherit;cursor:pointer;box-shadow:0 1px 2px rgb(0 0 0/.08)}
.seatjs-view3d button:hover{background:var(--seatjs-control-hover,light-dark(#f1f5f9,#334155))}
.seatjs-view3d button[aria-pressed=true]{background:var(--seatjs-active-bg,light-dark(#0f172a,#f8fafc));color:var(--seatjs-active-text,light-dark(#fff,#0f172a))}
.seatjs-view3d button:focus-visible{outline:2px solid var(--seatjs-focus,light-dark(#0f172a,#f8fafc));outline-offset:2px}
.seatjs-view3d svg{inline-size:16px;block-size:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
@media (pointer:coarse){.seatjs-view3d button{inline-size:44px;block-size:44px;border-radius:10px}}
@media (pointer:coarse) and (max-width:640px){.seatjs-view3d{inset-block-end:60px;flex-direction:column-reverse}}
.seatjs[data-view3d] .seatjs-svg{transform-style:preserve-3d;border-radius:8px;background:var(--seatjs-board,light-dark(#fff,#131d31))}
.seatjs[data-view3d] .seatjs-pins{display:none}
@media (prefers-reduced-motion:no-preference){.seatjs-svg{transition:transform .3s}}
`;

const ICONS = {
  tiltMore: '<path d="M4 10l4 4 4-4M8 14V2"/>',
  tiltLess: '<path d="M4 6l4-4 4 4M8 2v12"/>',
  rotateView: '<path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3"/>',
  resetView: '<path d="M2 8l6-5 6 5M4 7v6h8V7"/>',
};

const MAX_PITCH = 60;
const clampPitch = (deg: number) => Math.min(MAX_PITCH, Math.max(0, deg));

/**
 * 2D/3D toggle with tilt, rotate and reset buttons in the bottom-end corner. 3D tilts the drawn SVG
 * with a CSS transform, so seats stay real DOM: clicks, hover, focus and screen readers are unchanged.
 *
 * ponytail: this is a flat plane in perspective, and seats shrink with the tilt while the tap-to-zoom
 * threshold still assumes their flat size. Raked tiers, extruded seats or a view from a seat need
 * per-seat heights and a WebGL (Three.js) renderer in place of this chunk.
 */
export function mount(map: SeatMap, options: View3dOptions): () => void {
  const doc = map.root.ownerDocument;
  if (!doc.getElementById('seatjs-view3d-style')) {
    const s = doc.createElement('style');
    s.id = 'seatjs-view3d-style';
    s.textContent = CSS;
    doc.head.append(s);
  }
  const viewport = map.root.querySelector<HTMLElement>('.seatjs-viewport')!;
  const svg = viewport.querySelector<SVGSVGElement>('.seatjs-svg')!;
  const home = { pitch: clampPitch(options.pitch ?? 45), yaw: options.yaw ?? 0 };
  let { pitch, yaw } = home;
  let on = options.enabled ?? false;
  let W = 0;
  let H = 0;

  const apply = () => {
    W = viewport.clientWidth;
    H = viewport.clientHeight;
    map.root.toggleAttribute('data-view3d', on);
    if (!on) {
      svg.style.transform = '';
      map.unproject = null;
      return;
    }
    // The camera stays at least a diagonal away, so no corner can swing behind it.
    const d = Math.max(options.perspective ?? 1200, Math.hypot(W, H));
    const rad = Math.PI / 180;
    const [sinP, cosP, sinY, cosY] = [Math.sin(pitch * rad), Math.cos(pitch * rad), Math.sin(yaw * rad), Math.cos(yaw * rad)];
    // Shrink the result until its four corners fit, so panning can still reach every seat.
    let mx = 0;
    let my = 0;
    for (const [x, y] of [[W, H], [-W, H], [W, -H], [-W, -H]] as const) {
      const a = (x * cosY - y * sinY) / 2;
      const b = (x * sinY + y * cosY) / 2;
      const f = d / (d - b * sinP);
      mx = Math.max(mx, Math.abs(a * f));
      my = Math.max(my, Math.abs(b * cosP * f));
    }
    const scale = Math.min(1, W / 2 / mx, H / 2 / my) || 1; // NaN while the map has no size
    svg.style.transform = `scale(${scale}) perspective(${d}px) rotateX(${pitch}deg) rotateZ(${yaw}deg)`;
    // The inverse of that transform. The floor keeps points above the horizon finite.
    map.unproject = ({ x, y }) => {
      const sx = (x - W / 2) / scale;
      const sy = (y - H / 2) / scale;
      const b = (sy * d) / Math.max(d * cosP + sy * sinP, d / 20);
      const a = (sx * (d - b * sinP)) / d;
      return { x: a * cosY + b * sinY + W / 2, y: b * cosY - a * sinY + H / 2 };
    };
  };

  const bar = doc.createElement('div');
  bar.className = 'seatjs-view3d';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', map.strings.view3d);
  const button = (name: 'view3d' | keyof typeof ICONS, html: string, run: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.dataset.control = name;
    b.title = map.strings[name];
    b.setAttribute('aria-label', map.strings[name]);
    b.innerHTML = html;
    b.addEventListener('click', () => {
      run();
      sync();
    });
    bar.append(b);
    return b;
  };
  const tool = (name: keyof typeof ICONS, run: () => void) => button(name, `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[name]}</svg>`, run);
  // First in the DOM but drawn at the corner, so it stays put when the others appear.
  const toggle = button('view3d', '3D', () => (on = !on));
  const tools = [
    tool('tiltMore', () => (pitch = clampPitch(pitch + 10))),
    tool('tiltLess', () => (pitch = clampPitch(pitch - 10))),
    tool('rotateView', () => (yaw += 45)), // never wrapped, so the turn always animates forwards
    tool('resetView', () => ({ pitch, yaw } = home)),
  ];
  const sync = () => {
    toggle.setAttribute('aria-pressed', String(on));
    tools.forEach((b) => (b.hidden = !on));
    apply();
  };
  sync();
  map.overlay.append(bar);

  // `zoom` also fires after a resize, which changes the fit.
  const off = map.on('zoom', () => {
    if (on && (viewport.clientWidth !== W || viewport.clientHeight !== H)) apply();
  });
  return () => {
    off();
    on = false;
    apply();
    bar.remove();
  };
}
