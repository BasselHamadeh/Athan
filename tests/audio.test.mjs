import assert from 'node:assert/strict';
import test from 'node:test';

let playCalls = 0;
globalThis.Audio = class {
  get volume() { return 1; }
  set volume(_) {}
  play() { playCalls++; return Promise.resolve(); }
  pause() {}
  addEventListener() {}
};
globalThis.location = { href: 'https://athan.test/' };

const { Player } = await import('../web/js/audio.js');

test('playWithSources starts playback synchronously for a user gesture', async () => {
  playCalls = 0;
  const player = new Player(async () => { throw new Error('source lookup should be bypassed'); });
  const playback = player.playWithSources('makkah_mulla', ['https://audio.test/athan.mp3'], { kind: 'athan' });

  assert.equal(playCalls, 1);
  assert.equal(await playback, true);
});
