import assert from 'node:assert/strict';
import test from 'node:test';

let playCalls = 0;
const actions = [];
let nextPlay;
globalThis.Audio = class {
  get volume() { return 1; }
  set volume(_) {}
  play() { playCalls++; actions.push('play'); const p = nextPlay; nextPlay = null; return p || Promise.resolve(); }
  pause() { actions.push('pause'); }
  addEventListener() {}
};
globalThis.location = { href: 'https://athan.test/' };

const { Player } = await import('../web/js/audio.js');

test('playWithSources starts same-origin audio synchronously for a user gesture', async () => {
  playCalls = 0;
  const player = new Player(async () => { throw new Error('source lookup should be bypassed'); });
  const playback = player.playWithSources('makkah_mulla', ['/audio/makkah_mulla'], { kind: 'athan' });

  assert.equal(playCalls, 1);
  assert.equal(await playback, true);
});

test('a pending unlock does not pause Athan started by the same tap', async () => {
  actions.length = 0;
  playCalls = 0;
  let finishUnlock;
  nextPlay = new Promise((resolve) => { finishUnlock = resolve; });
  const player = new Player(async () => []);
  const unlocking = player.unlock();
  const playback = player.playWithSources('makkah_mulla', ['/audio/makkah_mulla'], { kind: 'athan' });

  finishUnlock();
  await Promise.all([unlocking, playback]);

  assert.equal(actions.at(-1), 'play');
});
