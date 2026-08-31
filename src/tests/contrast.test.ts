import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Colour contrast, asserted rather than assumed.
 *
 * Every colour in the app resolves to a token in `globals.css`, so contrast can
 * be checked once, here, instead of hoped for across two hundred components. A
 * palette tweak that makes secondary text unreadable now fails the build rather
 * than shipping and being noticed by someone who cannot read it.
 *
 * Thresholds follow WCAG 2.2:
 *   4.5:1  normal body text  (1.4.3 Contrast Minimum)
 *   3:1    large text, icons, and the boundary of a UI control (1.4.11)
 *
 * Purely decorative dividers carry no requirement and are not listed.
 */

type Hsl = [number, number, number];

function parseTokens(block: string): Record<string, Hsl> {
  const out: Record<string, Hsl> = {};
  for (const match of block.matchAll(/--([a-z-]+):\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/g)) {
    out[match[1]] = [Number(match[2]), Number(match[3]), Number(match[4])];
  }
  return out;
}

function hslToRgb([h, s, l]: Hsl): [number, number, number] {
  const sat = s / 100;
  const light = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

function luminance(colour: Hsl): number {
  const [r, g, b] = hslToRgb(colour).map((channel) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Hsl, b: Hsl): number {
  const [lighter, darker] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

const css = readFileSync(path.resolve(process.cwd(), 'src/app/globals.css'), 'utf8');
const light = parseTokens(css.slice(css.indexOf(':root {'), css.indexOf('.dark {')));
const dark = parseTokens(css.slice(css.indexOf('.dark {')));

/** [foreground, background, minimum ratio, what it is] */
const PAIRS: [string, string, number, string][] = [
  ['foreground', 'background', 4.5, 'body text on the page'],
  ['foreground', 'card', 4.5, 'body text on a card'],
  ['card-foreground', 'card', 4.5, 'card text'],
  ['popover-foreground', 'popover', 4.5, 'menu text'],
  ['muted-foreground', 'background', 4.5, 'secondary text'],
  ['muted-foreground', 'muted', 4.5, 'secondary text on a muted surface'],
  ['primary-foreground', 'primary', 4.5, 'primary button label'],
  ['secondary-foreground', 'secondary', 4.5, 'secondary button label'],
  ['accent-foreground', 'accent', 4.5, 'accent button label'],
  ['destructive-foreground', 'destructive', 4.5, 'destructive button label'],
  ['success-foreground', 'success', 4.5, 'success button label'],
  ['warning-foreground', 'warning', 4.5, 'warning button label'],
  ['primary', 'primary-soft', 4.5, 'text on a primary chip'],
  ['primary', 'background', 3, 'links and primary icons'],
  ['success', 'background', 3, 'success text and icons'],
  ['warning', 'background', 3, 'warning text and icons'],
  ['destructive', 'background', 3, 'error text and icons'],
  ['ring', 'background', 3, 'the focus ring'],
  // 1.4.11: a form control has to be distinguishable from its surroundings.
  ['input', 'background', 3, 'the border of a form control'],
  ['input', 'card', 3, 'the border of a form control on a card'],
];

for (const [mode, tokens] of [
  ['light', light],
  ['dark', dark],
] as const) {
  describe(`${mode} palette`, () => {
    it('defines every token the app relies on', () => {
      const referenced = new Set(PAIRS.flatMap(([fg, bg]) => [fg, bg]));
      const missing = [...referenced].filter((token) => !tokens[token]);
      expect(missing).toEqual([]);
    });

    for (const [fg, bg, minimum, label] of PAIRS) {
      it(`${label} meets ${minimum}:1`, () => {
        const ratio = contrast(tokens[fg], tokens[bg]);
        expect(
          Number(ratio.toFixed(2)),
          `--${fg} on --${bg} is ${ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(minimum);
      });
    }
  });
}
