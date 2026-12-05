// A short burst of falling sparkles for a finished week. Skipped for people who asked for less motion.
const PALETTES = {
  dark: ['#f4d77a', '#ffe9a8', '#9ec5ff', '#ffffff', '#ffb38a'],
  light: ['#e0a823', '#f2c14e', '#3d86d6', '#e8684a', '#7a62c8'], // white would vanish on the day sky
};

export function confetti(count = 36) {
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const COLOURS = PALETTES[document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'];
    const layer = document.createElement('div');
    layer.className = 'confetti';
    layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < count; i++) {
      const bit = document.createElement('i');
      bit.style.setProperty('--x', `${Math.round(Math.random() * 100)}vw`);
      bit.style.setProperty('--dx', `${Math.round(Math.random() * 160 - 80)}px`);
      bit.style.setProperty('--d', `${(1.6 + Math.random() * 1.2).toFixed(2)}s`);
      bit.style.setProperty('--w', `${(Math.random() * 0.5).toFixed(2)}s`);
      bit.style.setProperty('--c', COLOURS[i % COLOURS.length]);
      layer.append(bit);
    }
    document.body.append(layer);
    setTimeout(() => layer.remove(), 3400);
  } catch { /* decoration only */ }
}
