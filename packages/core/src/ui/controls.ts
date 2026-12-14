import type { SeatMap } from '../seatmap';

const CSS = `
.seatjs-controls{position:absolute;inset-block-start:8px;inset-inline-end:8px;display:flex;flex-direction:column;gap:4px}
.seatjs-controls button{display:grid;place-items:center;inline-size:32px;block-size:32px;padding:0;border:1px solid var(--seatjs-control-border,light-dark(#cbd5e1,#475569));border-radius:6px;background:var(--seatjs-control-bg,light-dark(#fff,#1e293b));color:var(--seatjs-control-text,light-dark(#0f172a,#f8fafc));cursor:pointer;box-shadow:0 1px 2px rgb(0 0 0/.08)}
.seatjs-controls button:hover{background:var(--seatjs-control-hover,light-dark(#f1f5f9,#334155))}
.seatjs-controls button:focus-visible{outline:2px solid var(--seatjs-focus,light-dark(#0f172a,#f8fafc));outline-offset:2px}
.seatjs-controls svg{inline-size:16px;block-size:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
@media (pointer:coarse){.seatjs-controls button{inline-size:44px;block-size:44px;border-radius:10px}.seatjs-controls svg{inline-size:20px;block-size:20px}}
@media (pointer:coarse) and (max-width:640px){.seatjs-controls{inset-block:auto 8px;flex-direction:row}}
.seatjs:fullscreen{background:var(--seatjs-bg,light-dark(#f8fafc,#0b1220))}
.seatjs:fullscreen .seatjs-viewport{aspect-ratio:auto;block-size:100vh;max-block-size:none;max-inline-size:none;border-radius:0}
`;

const ICONS = {
  zoomIn: '<path d="M8 3v10M3 8h10"/>',
  zoomOut: '<path d="M3 8h10"/>',
  resetZoom: '<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9M2.5 2.5v3h3"/>',
  fullscreen: '<path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"/>',
  exitFullscreen: '<path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4"/>',
};

/**
 * Zoom in / out / reset and full-screen buttons in the map's top corner (a bottom row on phones).
 * Zoom out and reset show only while zoomed; full screen only where the browser allows it.
 */
export function mount(map: SeatMap): () => void {
  const doc = map.root.ownerDocument;
  if (!doc.getElementById('seatjs-controls-style')) {
    const style = doc.createElement('style');
    style.id = 'seatjs-controls-style';
    style.textContent = CSS;
    doc.head.appendChild(style);
  }
  const bar = doc.createElement('div');
  bar.className = 'seatjs-controls';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', map.strings.controls);
  const label = (b: HTMLButtonElement, name: keyof typeof ICONS) => {
    b.dataset.control = name;
    b.title = map.strings[name];
    b.setAttribute('aria-label', map.strings[name]);
    b.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${ICONS[name]}</svg>`;
  };
  const button = (name: keyof typeof ICONS, run: () => void) => {
    const b = doc.createElement('button');
    b.type = 'button';
    label(b, name);
    b.addEventListener('click', run);
    bar.append(b);
    return b;
  };
  button('zoomIn', () => map.zoomIn());
  const out = button('zoomOut', () => map.zoomOut());
  const reset = button('resetZoom', () => map.resetZoom());
  const sync = ({ scale }: { scale: number }) => {
    out.hidden = reset.hidden = scale <= 1.01;
  };
  sync({ scale: map.scale });
  const offs: (() => unknown)[] = [map.on('zoom', sync)];
  if (doc.fullscreenEnabled) {
    const full = () => doc.fullscreenElement === map.root;
    const fs = button('fullscreen', () => void (full() ? doc.exitFullscreen() : map.root.requestFullscreen()));
    const onChange = () => label(fs, full() ? 'exitFullscreen' : 'fullscreen');
    doc.addEventListener('fullscreenchange', onChange);
    offs.push(() => doc.removeEventListener('fullscreenchange', onChange));
  }
  map.overlay.append(bar);
  return () => {
    offs.forEach((off) => off());
    bar.remove();
  };
}
