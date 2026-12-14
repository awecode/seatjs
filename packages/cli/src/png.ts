import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// resvg-wasm cannot see system fonts, so seat and row labels need one font file handed in.
// `--font` names one; otherwise the first hit from a fixed list of common sans fonts.
// ponytail: labels drop out on a system with none of these and no --font. Upgrade path: a bundled font.
const FONT_CANDIDATES = [
  '/System/Library/Fonts/Supplemental/Arial.ttf',
  '/Library/Fonts/Arial.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/TTF/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  '/usr/share/fonts/liberation-sans/LiberationSans-Regular.ttf',
  'C:\\Windows\\Fonts\\arial.ttf',
];

let ready: Promise<typeof import('@resvg/resvg-wasm')> | undefined;

function load() {
  ready ??= import('@resvg/resvg-wasm').then(async (mod) => {
    const wasm = readFileSync(createRequire(import.meta.url).resolve('@resvg/resvg-wasm/index_bg.wasm'));
    await mod.initWasm(wasm);
    return mod;
  });
  return ready;
}

/** Rasterises an SVG string to PNG bytes. `width` scales the output; omit it for the SVG's own size. */
export async function svgToPng(svg: string, width?: number, fontFile?: string): Promise<Uint8Array> {
  const { Resvg } = await load();
  const font = fontFile ?? FONT_CANDIDATES.find((p) => existsSync(p));
  const resvg = new Resvg(svg, {
    fitTo: width ? { mode: 'width', value: width } : { mode: 'original' },
    // resvg falls back to any loaded font when the SVG's font-family doesn't match, so no family names here.
    font: { fontBuffers: font ? [readFileSync(font)] : [] },
  });
  const png = resvg.render().asPng();
  resvg.free();
  return png;
}
