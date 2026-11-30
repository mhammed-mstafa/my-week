// Sound effects: tiny mp3s played through Web Audio. Everything here fails quietly, so audio can never break saving.
export const SOUND_KEY = 'mw_sound';
export const SOUND_FILES = { check: 'sounds/check.mp3', missed: 'sounds/missed.mp3', celebrate: 'sounds/celebrate.mp3' };
const THROTTLE_MS = 60;

export function createSound({
  storage = globalThis.localStorage,
  fetchFn = globalThis.fetch && globalThis.fetch.bind(globalThis),
  AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext,
  clock = () => Date.now(),
} = {}) {
  // On unless the listener turned it off. A blocked or broken storage means "on", and is never fatal.
  let enabled = true;
  try { enabled = storage.getItem(SOUND_KEY) !== '0'; } catch { /* keep the default */ }

  const bytes = {}; // name -> Promise<ArrayBuffer|null>, fetched early so the first tap isn't silent
  let ctx = null, decoded = null, voice = null, lastAt = -Infinity;

  function prefetch() {
    if (!fetchFn) return;
    for (const [name, url] of Object.entries(SOUND_FILES)) {
      if (bytes[name]) continue;
      bytes[name] = Promise.resolve()
        .then(() => fetchFn(url))
        .then(res => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
    }
  }

  // The browser only lets audio start after a tap, so the context is made (and resumed) on the first one.
  function unlock() {
    try {
      if (!AudioCtx) return;
      if (!ctx) {
        ctx = new AudioCtx();
        prefetch();
        decoded = Promise.all(Object.keys(SOUND_FILES).map(async name => {
          try {
            const data = await bytes[name];
            return [name, data ? await ctx.decodeAudioData(data) : null];
          } catch { return [name, null]; }
        })).then(Object.fromEntries);
      }
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    } catch { /* no audio: carry on */ }
  }

  async function play(name) {
    try {
      if (!enabled || !SOUND_FILES[name]) return;
      const at = clock();
      if (at - lastAt < THROTTLE_MS) return;
      lastAt = at;
      unlock();
      if (!decoded) return;
      const buffer = (await decoded)[name];
      if (!buffer || !enabled) return;
      if (voice) { try { voice.stop(); } catch { /* already ended */ } } // one voice at a time
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => { if (voice === source) voice = null; };
      voice = source;
      source.start();
    } catch { /* never let a sound break the app */ }
  }

  function setEnabled(value) {
    enabled = !!value;
    if (!enabled && voice) { try { voice.stop(); } catch { /* already ended */ } voice = null; }
    try { storage.setItem(SOUND_KEY, enabled ? '1' : '0'); } catch { /* the choice still holds for this visit */ }
  }

  prefetch();
  return { play, unlock, setEnabled, isEnabled: () => enabled };
}
