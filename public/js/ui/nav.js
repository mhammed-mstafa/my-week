// The week header: the dates on show and moving between weeks. Weeks are fetched on demand.
import { prevKey, shiftWeek, todayKey, weekHijriText, weekRangeText } from '../dates.js';
import { $ } from '../dom.js';
import { addSwipe } from '../gestures.js';

export function createNav({ store, sync, onShow, onExpired }) {
  function renderHeader() {
    $('#range').textContent = weekRangeText(store.cur);
    $('#hijri').textContent = weekHijriText(store.cur);
    // Always rendered (visibility, not display): the header keeps one height on every week,
    // so the page never shifts when moving between weeks or mid-drag.
    const today = $('#todayBtn');
    today.hidden = false;
    today.style.visibility = store.cur === todayKey() ? 'hidden' : 'visible';
  }

  // A click while a fetch is in flight supersedes it.
  async function goTo(key) {
    const seq = ++store.navSeq, epoch = sync.epoch();
    store.target = key;
    let error;
    try {
      await sync.loadWeeks([key, prevKey(key)]);
    } catch (e) {
      error = e;
    }
    const latest = seq === store.navSeq;
    // The account changed while the request was out: its answer (even a 401) is not about this session.
    if (epoch !== sync.epoch()) {
      if (latest) store.target = store.cur;
      return;
    }
    if (error) {
      if (error.status === 401) return onExpired();
      if (latest) {
        store.target = store.cur;
        sync.setLoadFailed(true);
      }
      return;
    }
    if (!latest) return;
    sync.setLoadFailed(false);
    store.cur = key;
    onShow(true);
  }

  function step(direction) {
    const key = shiftWeek(store.target, direction);
    const done = goTo(key);
    // warm the next week in the same direction so the following click is instant
    const ahead = shiftWeek(key, direction);
    sync.loadWeeks([ahead, prevKey(ahead)]).catch(() => {});
    return done;
  }

  $('#prevBtn').onclick = () => step(-1);
  $('#nextBtn').onclick = () => step(1);
  $('#todayBtn').onclick = () => goTo(todayKey());

  // Drag-follow paging: the live week follows the finger while the neighbour week slides in beside it.
  // The panes are inert clones of <main> rendered for the adjacent weeks, parked just off screen.
  function makePane() {
    const pane = document.querySelector('main').cloneNode(true);
    pane.classList.add('pager-adj');
    pane.setAttribute('aria-hidden', 'true');
    return pane;
  }

  async function prepPanes() {
    const key = store.cur, nextK = shiftWeek(key, 1), prevK = shiftWeek(key, -1);
    try { await sync.loadWeeks([key, nextK, prevK]); } catch (e) { return null; }
    let next, prev;
    try {
      store.cur = nextK; onShow(false); next = makePane();
      store.cur = prevK; onShow(false); prev = makePane();
    } finally {
      store.cur = key; onShow(false);
    }
    // Position from the settled current-week layout, not from the mid-render state the clones came from.
    const r = document.querySelector('main').getBoundingClientRect();
    for (const pane of [next, prev]) {
      pane.style.left = `${r.left + scrollX}px`;
      pane.style.top = `${r.top + scrollY}px`;
      pane.style.width = `${r.width}px`;
    }
    next.style.transform = 'translateX(-100%)';
    prev.style.transform = 'translateX(100%)';
    document.body.append(next, prev);
    return { next, prev };
  }

  function dragPanes(dx, panes) {
    const main = document.querySelector('main');
    main.classList.add('pager-live');
    main.style.transform = `translateX(${dx}px)`;
    panes.next.style.transform = `translateX(calc(-100% + ${dx}px))`;
    panes.prev.style.transform = `translateX(calc(100% + ${dx}px))`;
  }

  function dropPanes(panes) { if (panes) { panes.next.remove(); panes.prev.remove(); } }

  function finishPanes(intent, panes, commit) {
    const main = document.querySelector('main');
    if (!panes) { if (intent) commit(intent); return; }
    main.classList.remove('pager-live');
    main.classList.add('pager-anim');
    panes.next.classList.add('pager-anim');
    panes.prev.classList.add('pager-anim');
    main.style.transform = `translateX(${intent === 'right' ? -100 : intent === 'left' ? 100 : 0}%)`;
    panes.next.style.transform = `translateX(${intent === 'right' ? 0 : -100}%)`;
    panes.prev.style.transform = `translateX(${intent === 'left' ? 0 : 100}%)`;
    setTimeout(() => {
      Promise.resolve(intent ? commit(intent) : null).then(() => {
        // The main page now shows what the pane showed: snap back with no transition, no flicker.
        main.classList.remove('pager-anim');
        main.classList.add('pager-live');
        main.style.transform = '';
        dropPanes(panes);
        requestAnimationFrame(() => requestAnimationFrame(() => main.classList.remove('pager-live')));
      });
    }, 240);
  }

  // Touch: drag right brings the next week, left goes back (like turning pages of an Arabic book), same as /v2.
  addSwipe(document.querySelector('main'), {
    onSwipe: dir => step(dir === 'right' ? 1 : -1),
    enabled: () => !document.querySelector('dialog[open]') && !document.body.classList.contains('locked'),
    pager: { prep: prepPanes, drag: dragPanes, finish: finishPanes, drop: dropPanes },
  });

  return { renderHeader, goTo };
}
