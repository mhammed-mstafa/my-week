// The connection pill: "offline" stays up for as long as the server can't be reached;
// "connected" shows briefly after it comes back and then goes away.
import { CONNECTION } from '../offline/connectivity.js';
import { $ } from '../dom.js';

const VIEWS = {
  [CONNECTION.OFFLINE]: { icon: 'ph-wifi-slash', text: 'غير متصل بالإنترنت' },
  [CONNECTION.RECONNECTED]: { icon: 'ph-wifi-high', text: 'تم الاتصال' },
};

export function createConnectionIndicator(el = $('#connection')) {
  function render(state) {
    const view = VIEWS[state];
    el.hidden = !view;
    el.dataset.state = view ? state : '';
    if (!view) return void (el.textContent = '');
    el.replaceChildren();
    const icon = document.createElement('i');
    icon.className = `ph-bold ${view.icon}`;
    icon.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.textContent = view.text;
    el.append(icon, label);
  }
  return { render };
}
