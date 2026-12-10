// Text on a restaurant's solid colour block: pick ink or white, whichever contrasts more (WCAG 2.2 relative
// luminance). If neither reaches 4.5:1 the block is toned toward canvas so text on it always passes.
const INK = "#121212";
const WHITE = "#ffffff";
const HEX = /^#[0-9a-f]{6}$/i;

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function mix(hex: string, toward: string, t: number): string {
  const a = channels(hex);
  const b = channels(toward);
  return `#${a.map((c, i) => Math.round(c + (b[i] - c) * t).toString(16).padStart(2, "0")).join("")}`;
}

export interface BlockColours {
  background: string;
  text: string;
  /** Secondary text (labels): same hue as the text at reduced strength, still at least 4.5:1 */
  muted: string;
}

export function readableOn(accent: string): BlockColours {
  let background = HEX.test(accent) ? accent.toLowerCase() : "#d9d7d1";
  // Lighten toward canvas in small steps until ink passes (only needed for mid-tone accents)
  for (let i = 0; i < 10 && Math.max(contrast(background, INK), contrast(background, WHITE)) < 4.5; i++) {
    background = mix(background, "#f7f6f3", 0.15);
  }
  const text = contrast(background, INK) >= contrast(background, WHITE) ? INK : WHITE;
  // Muted: blend the text toward the background while keeping 4.5:1
  let muted = text;
  for (let t = 0.05; t <= 0.5; t += 0.05) {
    const candidate = mix(text, background, t);
    if (contrast(candidate, background) < 4.5) break;
    muted = candidate;
  }
  return { background, text, muted };
}
