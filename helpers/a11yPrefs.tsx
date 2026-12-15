// Reading comfort settings: text size, an easier-to-read look, stronger contrast and less motion. Saved on this device.
export type A11y = { size: 100 | 115 | 130 | 150; easy: boolean; contrast: boolean; calm: boolean };
export const DEFAULT_A11Y: A11y = { size: 100, easy: false, contrast: false, calm: false };
const KEY = "smith.a11y";

export function loadA11y(): A11y {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || "{}");
    return {
      size: [100, 115, 130, 150].includes(r.size) ? r.size : 100,
      easy: !!r.easy,
      contrast: !!r.contrast,
      calm: !!r.calm,
    };
  } catch {
    return DEFAULT_A11Y;
  }
}

export function applyA11y(p: A11y) {
  const el = document.documentElement;
  el.style.fontSize = p.size === 100 ? "" : `${p.size}%`;
  el.classList.toggle("a11y-easy", p.easy);
  el.classList.toggle("a11y-contrast", p.contrast);
  el.classList.toggle("a11y-calm", p.calm);
}

export function saveA11y(p: A11y) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
  applyA11y(p);
}
