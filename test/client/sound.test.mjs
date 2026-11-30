import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SOUND_KEY, createSound } from '../../public/js/sound.js';

const memory = (initial = {}) => {
  const data = { ...initial };
  return { getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, data };
};

// A fake Web Audio: counts started sources.
function fakeAudio() {
  const log = { started: 0, stopped: 0, created: 0 };
  class Ctx {
    constructor() { log.created++; this.state = 'running'; this.destination = {}; }
    resume() { return Promise.resolve(); }
    decodeAudioData(data) { return Promise.resolve({ data }); }
    createBufferSource() {
      return { connect() {}, start() { log.started++; }, stop() { log.stopped++; } };
    }
  }
  const fetchFn = async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) });
  return { log, Ctx, fetchFn };
}

test('sound is on by default and mute is remembered', () => {
  const storage = memory();
  const s = createSound({ storage, fetchFn: null, AudioCtx: null });
  assert.equal(s.isEnabled(), true);
  s.setEnabled(false);
  assert.equal(storage.data[SOUND_KEY], '0');
  assert.equal(createSound({ storage, fetchFn: null, AudioCtx: null }).isEnabled(), false);
  s.setEnabled(true);
  assert.equal(createSound({ storage, fetchFn: null, AudioCtx: null }).isEnabled(), true);
});

test('muted means nothing plays', async () => {
  const { log, Ctx, fetchFn } = fakeAudio();
  const s = createSound({ storage: memory({ [SOUND_KEY]: '0' }), fetchFn, AudioCtx: Ctx });
  await s.play('check');
  assert.equal(log.started, 0);
});

test('plays when on, throttles quick repeats, one voice at a time', async () => {
  const { log, Ctx, fetchFn } = fakeAudio();
  let now = 1000;
  const s = createSound({ storage: memory(), fetchFn, AudioCtx: Ctx, clock: () => now });
  await s.play('check');
  assert.equal(log.started, 1);
  now += 20;
  await s.play('missed'); // inside the 60 ms window
  assert.equal(log.started, 1);
  now += 100;
  await s.play('missed');
  assert.equal(log.started, 2);
  assert.equal(log.stopped, 1); // the first one was cut off
});

test('turning sound off stops the current one', async () => {
  const { log, Ctx, fetchFn } = fakeAudio();
  const s = createSound({ storage: memory(), fetchFn, AudioCtx: Ctx });
  await s.play('celebrate');
  s.setEnabled(false);
  assert.equal(log.stopped, 1);
});

test('broken storage, missing audio and failed downloads never throw', async () => {
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  const s = createSound({ storage: bad, fetchFn: async () => { throw new Error('offline'); }, AudioCtx: fakeAudio().Ctx });
  assert.equal(s.isEnabled(), true);
  await s.play('check');
  s.setEnabled(false);
  await createSound({ storage: memory(), fetchFn: null, AudioCtx: null }).play('check');
  await s.play('nope');
});
