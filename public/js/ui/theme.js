// The "المظهر" switch in the settings dialog: تلقائي (follow the phone) / فاتح / غامق.
// The mode itself is applied by /theme-init.js (window.mwTheme); this only draws the choice and passes taps on.
export const THEME_CHOICES = [['system', 'تلقائي', 'circle-half'], ['light', 'فاتح', 'sun-horizon'], ['dark', 'غامق', 'moon-stars']];

export function renderThemeSwitch(group, pref) {
  for (const b of group.querySelectorAll('[data-theme-pref]')) b.setAttribute('aria-checked', String(b.dataset.themePref === pref));
}

export function initThemeSwitch(theme = window.mwTheme, group = document.querySelector('#themeSwitch')) {
  if (!theme || !group) return;
  renderThemeSwitch(group, theme.get());
  group.addEventListener('click', e => {
    const b = e.target.closest('[data-theme-pref]');
    if (!b) return;
    theme.set(b.dataset.themePref);
    renderThemeSwitch(group, theme.get());
  });
}
