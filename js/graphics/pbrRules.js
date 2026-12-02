// Mesh Rework: what a surface really is, from the values its builder gave it (pure: no Three.js). The builders say things
// like "blue, a bit metallic"; real surfaces are either bare metal (metalness 1, coloured reflections) or not metal at all
// (metalness 0: paint, plastic, rubber, wood, concrete), with colours inside the range real materials have.
//   pbrFor({ hex, metalness, roughness, transparent, emissive, hasMap, vertexColors })
//     → { family, hex, metalness, roughness, envMapIntensity }
//   (bare metals show nothing but their reflection, so they mirror their surroundings more strongly: METAL_ENV; in a dim
//   hall they had gone near-black)
// Hues are kept: red, green, amber and the air's blues carry meaning in the lessons.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function toHsl(hex) {
  const r = ((hex >> 16) & 255) / 255;
  const g = ((hex >> 8) & 255) / 255;
  const b = (hex & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-6) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h / 6, s, l };
}

function toHex({ h, s, l }) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h * 6) % 6];
  const byte = (v) => Math.round(clamp(v + m, 0, 1) * 255);
  return (byte(r) << 16) | (byte(g) << 8) | byte(b);
}

const METAL_ENV = 1.7;
const BARE_METALS = new Set(['copper', 'brass', 'anodised', 'chrome', 'aluminium', 'steel']);

export function pbrFor(material) {
  const r = classify(material);
  return { ...r, envMapIntensity: BARE_METALS.has(r.family) ? METAL_ENV : 1 };
}

function classify({ hex = 0xffffff, metalness = 0, roughness = 1, transparent = false, emissive = 0, hasMap = false, vertexColors = false }) {
  const keep = (family) => ({ family, hex, metalness, roughness });
  if (emissive) return keep('lit'); // (lamps and LEDs: their colour is the message)
  if (transparent) return { family: 'clear', hex, metalness: 0, roughness: clamp(roughness, 0.05, 0.2) };
  if (hasMap) return keep('textured'); // (the texture already holds the colours)
  if (vertexColors) return { family: 'vertex', hex, metalness: 0, roughness: clamp(roughness, 0.4, 0.95) };

  const c = toHsl(hex);
  const chroma = c.s * (1 - Math.abs(2 * c.l - 1)); // (how colourful it really is: near-white and near-black have almost none)
  const hueDeg = c.h * 360;
  const warm = hueDeg >= 15 && hueDeg <= 60;

  if (metalness >= 0.55) {
    if (chroma > 0.12 && warm) return hueDeg < 30
      ? { family: 'copper', hex: 0xd9996b, metalness: 1, roughness: clamp(roughness, 0.26, 0.42) }
      : { family: 'brass', hex: 0xd6b264, metalness: 1, roughness: clamp(roughness, 0.26, 0.42) };
    if (chroma > 0.12) return { family: 'anodised', hex, metalness: 1, roughness: clamp(roughness, 0.32, 0.48) };
    if (roughness <= 0.16) return { family: 'chrome', hex: 0xdfe3e6, metalness: 1, roughness: 0.09 };
    // (a dark grey "metal" is painted steel (frames, guards, housings): as bare metal it mirrored the dark halls and
    // went near-black)
    if (c.l < 0.5) return { family: 'powderCoat', hex: toHex({ h: c.h, s: c.s, l: clamp(c.l, 0.2, 0.5) }), metalness: 0, roughness: clamp(roughness, 0.42, 0.6) };
    if (metalness < 0.8) return { family: 'aluminium', hex: 0xd8dcdf, metalness: 1, roughness: clamp(roughness, 0.3, 0.42) };
    return { family: 'steel', hex: 0xc2c6ca, metalness: 1, roughness: clamp(roughness, 0.24, 0.38) };
  }

  if (chroma >= 0.07) {
    const fibre = roughness >= 0.68 && warm && c.s < 0.65;
    const out = toHex({ h: c.h, s: c.s * (fibre ? 0.92 : 0.88), l: clamp(c.l, 0.12, 0.78) });
    if (fibre) return { family: 'fibre', hex: out, metalness: 0, roughness: clamp(roughness, 0.78, 0.92) };
    if (metalness >= 0.05) return { family: 'paint', hex: out, metalness: 0, roughness: clamp(roughness, 0.32, 0.5) };
    return { family: 'plastic', hex: out, metalness: 0, roughness: roughness >= 0.8 ? 0.62 : clamp(roughness, 0.38, 0.62) };
  }

  const grey = (l) => toHex({ h: c.h, s: c.s, l });
  if (c.l < 0.18 && roughness >= 0.7) return { family: 'rubber', hex: grey(clamp(c.l, 0.09, 0.14)), metalness: 0, roughness: 0.88 };
  if (c.l < 0.2) return { family: 'blackPlastic', hex: grey(clamp(c.l, 0.1, 0.2)), metalness: 0, roughness: clamp(roughness, 0.42, 0.62) };
  if (roughness >= 0.75) return { family: 'mineral', hex: grey(clamp(c.l, 0.2, 0.8)), metalness: 0, roughness: clamp(roughness, 0.82, 0.95) };
  if (metalness >= 0.05) return { family: 'powderCoat', hex: grey(clamp(c.l, 0.2, 0.82)), metalness: 0, roughness: clamp(roughness, 0.42, 0.62) };
  return { family: 'whitegoods', hex: grey(clamp(c.l, 0.2, 0.86)), metalness: 0, roughness: clamp(roughness, 0.4, 0.68) };
}
