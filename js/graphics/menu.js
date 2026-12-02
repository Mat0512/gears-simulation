/* ---------- Mesh Rework: the GRAPHICS menu on the entry page (the 2D page before START XR) ----------
   A small "Graphics · Ultra" button in a corner opens a card with the four presets (like a game's) and one row per option;
   a press on a row steps its value round, and the preset then reads Custom. In the ParallaxED UI spec's colours
   (orange on warm dark stone, Inter). On a Quest the learner sees this page in the browser before START XR, so it is
   chosen there; the resolution of a headset session changes from the next START XR.
   It never covers the START XR button: it sits in a top corner, its card stops well above the bottom edge, and it is
   drawn under the button (z-index 50 < three's XRButton 999), so START XR stays the topmost clickable element.
   mountGraphicsMenu({ corner: 'top-right' | 'top-left' | 'bottom-left' | 'bottom-right', parent }) -> { el, open(), close() } */
import { prefs, setPrefs, onPrefs, presetOf, nextValue, PRESETS, LABELS, PRESET_HINTS, OPTION_HINTS, GRAPHICS } from './settings.js';

const T = {
  panelBg: '#1C1917',
  panelBorder: '#3A3431',
  surface: '#292524',
  text: '#FAFAF9',
  textSecondary: '#D6D3D1',
  muted: '#A8A29E',
  accent: '#F97316',
  accentHover: '#FB923C',
  onAccent: '#1C1917',
};
const CSS = `
.gfx-menu{position:fixed;z-index:50;font-family:Inter,system-ui,sans-serif;color:${T.text};}
.gfx-menu.top-right{top:16px;right:16px;}.gfx-menu.top-left{top:16px;left:16px;}.gfx-menu.bottom-left{bottom:16px;left:16px;}.gfx-menu.bottom-right{bottom:16px;right:16px;}
.gfx-chip{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;gap:8px;align-items:center;height:40px;padding:0 16px;
  border-radius:20px;background:${T.surface};border:2px solid ${T.panelBorder};color:${T.text};font:600 14px Inter,system-ui,sans-serif;}
.gfx-chip:hover,.gfx-chip:focus-visible{border-color:${T.accent};}
.gfx-chip b{color:${T.accent};font-weight:700;}
.gfx-card{position:absolute;width:340px;max-width:calc(100vw - 32px);max-height:calc(100vh - 170px);overflow:auto;box-sizing:border-box;
  padding:16px;border-radius:12px;background:${T.panelBg};border:2px solid ${T.panelBorder};box-shadow:0 12px 40px rgba(0,0,0,.45);}
.gfx-menu.top-right .gfx-card{top:48px;right:0;}.gfx-menu.top-left .gfx-card{top:48px;left:0;}.gfx-menu.bottom-left .gfx-card{bottom:48px;left:0;}.gfx-menu.bottom-right .gfx-card{bottom:48px;right:0;}
.gfx-card[hidden]{display:none;}
.gfx-card h2{margin:0;font:700 18px Inter,system-ui,sans-serif;letter-spacing:.04em;}
.gfx-card p{margin:4px 0 12px;font:400 12px Inter,system-ui,sans-serif;color:${T.muted};}
.gfx-presets{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;}
.gfx-preset,.gfx-row{all:unset;box-sizing:border-box;cursor:pointer;border-radius:10px;background:${T.surface};border:2px solid ${T.panelBorder};}
.gfx-preset{padding:10px;text-align:center;}
.gfx-preset strong{display:block;font:700 16px Inter,system-ui,sans-serif;}
.gfx-preset span{display:block;font:400 11px Inter,system-ui,sans-serif;color:${T.muted};margin-top:2px;}
.gfx-preset:hover,.gfx-row:hover,.gfx-preset:focus-visible,.gfx-row:focus-visible{border-color:${T.accent};}
.gfx-preset.on{background:${T.accent};border-color:${T.accent};color:${T.onAccent};}
.gfx-preset.on span{color:${T.onAccent};}
.gfx-custom{font:600 12px Inter,system-ui,sans-serif;color:${T.accentHover};margin:-4px 0 10px;text-align:right;}
.gfx-row{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;margin-top:6px;}
.gfx-row div{flex:1;min-width:0;}
.gfx-row strong{display:block;font:600 13px Inter,system-ui,sans-serif;}
.gfx-row small{display:block;font:400 11px Inter,system-ui,sans-serif;color:${T.muted};}
.gfx-row em{font:700 12px Inter,system-ui,sans-serif;font-style:normal;padding:5px 10px;border-radius:12px;white-space:nowrap;
  background:rgba(255,255,255,.1);color:${T.textSecondary};}
.gfx-row em.on{background:${T.accent};color:${T.onAccent};}
.gfx-row.dim strong{color:${T.muted};}
.gfx-note{margin:10px 0 0 !important;}
`;

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
};

export function mountGraphicsMenu({ corner = 'top-right', parent = document.body } = {}) {
  if (!document.getElementById('gfx-menu-css')) {
    const style = el('style');
    style.id = 'gfx-menu-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const root = el('div', `gfx-menu ${corner}`);
  root.id = 'gfx-menu';
  const chip = el('button', 'gfx-chip');
  chip.type = 'button';
  chip.setAttribute('aria-haspopup', 'true');
  chip.setAttribute('aria-expanded', 'false');
  const card = el('div', 'gfx-card');
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Graphics');
  root.append(chip, card);
  parent.appendChild(root);

  function render() {
    const now = presetOf(prefs);
    chip.innerHTML = `Graphics · <b>${LABELS.preset[now]}</b>`;
    card.innerHTML = '';
    card.append(el('h2', null, 'GRAPHICS'), el('p', null, 'Ultra is the full look · High is the original · Medium and Low for a busy headset'));
    const grid = el('div', 'gfx-presets');
    for (const k of PRESETS) {
      const b = el('button', `gfx-preset${now === k ? ' on' : ''}`, `<strong>${LABELS.preset[k]}</strong><span>${PRESET_HINTS[k]}</span>`);
      b.type = 'button';
      b.dataset.preset = k;
      b.setAttribute('aria-pressed', String(now === k));
      b.addEventListener('click', () => setPrefs({ preset: k }));
      grid.append(b);
    }
    card.append(grid);
    if (now === 'custom') card.append(el('div', 'gfx-custom', 'Custom · your own mix'));
    const classic = prefs.materials !== 'realistic';
    for (const k of Object.keys(GRAPHICS)) {
      const needsReal = classic && (k === 'detail' || k === 'ao');
      const v = prefs[k];
      const on = v !== 'off' && v !== 'classic';
      const row = el('button', `gfx-row${needsReal ? ' dim' : ''}`,
        `<div><strong>${LABELS[k][0]}</strong><small>${needsReal ? 'With realistic materials only' : OPTION_HINTS[k]}</small></div><em class="${on ? 'on' : ''}">${LABELS[k][1][v]}</em>`);
      row.type = 'button';
      row.dataset.option = k;
      row.addEventListener('click', () => setPrefs({ [k]: nextValue(k, prefs[k]) }));
      card.append(row);
    }
    card.append(el('p', 'gfx-note', 'Saved on this device. Materials, detail, contact shading and shadows pause the view for a moment as they switch.'));
  }

  // (the card keeps clear of the START XR button: from a bottom corner it rises above it, from a top corner it stops short)
  const clearOfStart = () => {
    card.style.bottom = '';
    card.style.maxHeight = '';
    const start = [...document.querySelectorAll('button, a')].find((b) => !root.contains(b) && /START XR/i.test(b.textContent) && b.offsetParent);
    if (!start) return;
    const s = start.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    if (c.right < s.left || c.left > s.right || c.bottom < s.top || c.top > s.bottom) return;
    if (corner.startsWith('bottom')) {
      card.style.bottom = `${48 + (c.bottom - s.top) + 8}px`;
      card.style.maxHeight = `${Math.max(160, s.top - 8 - 16)}px`;
    } else card.style.maxHeight = `${Math.max(160, s.top - 8 - c.top)}px`;
  };
  const open = () => {
    card.hidden = false;
    chip.setAttribute('aria-expanded', 'true');
    clearOfStart();
  };
  const close = () => {
    card.hidden = true;
    chip.setAttribute('aria-expanded', 'false');
  };
  chip.addEventListener('click', (e) => {
    e.stopPropagation();
    if (card.hidden) open();
    else close();
  });
  card.addEventListener('click', (e) => e.stopPropagation());
  // (pointerdown, not click: orbit controls and the like see the canvas press first)
  document.addEventListener('pointerdown', (e) => {
    if (!root.contains(e.target)) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });

  // re-render on every change (the menu's own presses, the URL)
  onPrefs(render);
  return { el: root, open, close };
}
