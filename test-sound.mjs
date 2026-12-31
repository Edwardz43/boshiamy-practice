// Run: node test-sound.mjs (bundles src/sound.ts and src/comboAudio.ts with esbuild)
import { build } from "esbuild";
import assert from "node:assert/strict";

await build({
  entryPoints: ["src/sound.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/test-sound.mjs",
  logLevel: "error",
});
await build({
  entryPoints: ["src/comboAudio.ts"],
  bundle: true,
  format: "esm",
  outfile: "/tmp/test-comboAudio.mjs",
  logLevel: "error",
});

// Note: comboAudio imports from ./sound, so import the bundled comboAudio (which contains sound)
// OR better yet, expose both via a tiny combined entry or import from /tmp/test-sound-all.mjs so they share module state!
await build({
  stdin: {
    contents: `export * from "./src/sound.ts"; export * from "./src/comboAudio.ts"; export * from "./src/arenaAudio.ts"; export * from "./src/haptics.ts";`,
    resolveDir: process.cwd(),
    loader: "ts",
  },
  bundle: true,
  format: "esm",
  outfile: "/tmp/test-sound-bundle.mjs",
  logLevel: "error",
});

const AudioMod = await import("/tmp/test-sound-bundle.mjs");

function makeMockEnv(initialState = "running", opts = {}) {
  const instances = [];
  const audioSession = { type: "ambient" };

  class MockAudioContext {
    constructor() {
      this.state = initialState;
      this.currentTime = 1.0;
      this.destination = { id: "dest" };
      this.oscillators = [];
      this.bufferSources = [];
      this.filters = [];
      this.resumeCalls = 0;
      this.suspendCalls = 0;
      this.pendingResolvers = [];
      instances.push(this);
    }
    resume() {
      this.resumeCalls += 1;
      return new Promise((resolve) => {
        this.pendingResolvers.push(() => {
          this.state = "running";
          resolve();
        });
      });
    }
    suspend() {
      this.suspendCalls += 1;
      this.state = "suspended";
      return Promise.resolve();
    }
    resolveResume() {
      const list = this.pendingResolvers.splice(0);
      for (const fn of list) fn();
    }
    createOscillator() {
      const osc = {
        type: "sine",
        frequency: {
          calls: [],
          setValueAtTime(v, t) {
            this.calls.push(["set", v, t]);
          },
          exponentialRampToValueAtTime(v, t) {
            this.calls.push(["exp", v, t]);
          },
          cancelScheduledValues(t) {
            this.calls.push(["cancel", t]);
          },
        },
        started: null,
        stopped: null,
        disconnected: false,
        onended: null,
        connect() {},
        disconnect() {
          this.disconnected = true;
        },
        start(t) {
          this.started = t;
        },
        stop(t) {
          this.stopped = t;
        },
      };
      this.oscillators.push(osc);
      return osc;
    }
    createGain() {
      return {
        gain: {
          calls: [],
          setValueAtTime(v, t) {
            this.calls.push(["set", v, t]);
          },
          linearRampToValueAtTime(v, t) {
            this.calls.push(["lin", v, t]);
          },
          exponentialRampToValueAtTime(v, t) {
            this.calls.push(["exp", v, t]);
          },
          cancelScheduledValues(t) {
            this.calls.push(["cancel", t]);
          },
        },
        connect() {},
        disconnect() {},
      };
    }
    createBuffer(ch, len, sr) {
      return { ch, len, sr };
    }
    createBufferSource() {
      const src = {
        buffer: null,
        started: null,
        disconnected: false,
        onended: null,
        connect() {},
        disconnect() {
          this.disconnected = true;
        },
        start(t) {
          this.started = t;
        },
      };
      this.bufferSources.push(src);
      return src;
    }
  }
  if (opts.withBiquadFilter) {
    MockAudioContext.prototype.createBiquadFilter = function () {
      const f = {
        type: "lowpass",
        frequency: { calls: [], setValueAtTime(v, t) { this.calls.push(["set", v, t]); } },
        Q: { calls: [], setValueAtTime(v, t) { this.calls.push(["set", v, t]); } },
        connect() {},
        disconnect() {},
      };
      this.filters.push(f);
      return f;
    };
  }

  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { AudioContext: MockAudioContext },
  });
  const nav = { audioSession };
  if (opts.vibrate) nav.vibrate = opts.vibrate;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: nav,
  });

  return { instances, audioSession, MockAudioContext };
}

// 1) Shared single AudioContext across sound.ts & comboAudio.ts + AudioSession playback
{
  AudioMod.__resetAudioForTest();
  const env = makeMockEnv("running");
  AudioMod.playOkSound();
  AudioMod.playComboHitSound(5, "warm");
  AudioMod.playFeverTriggerSound();
  AudioMod.playComboBreakSound();
  AudioMod.playKeySound();
  AudioMod.playBadSound();
  AudioMod.playFanfareSound();

  assert.equal(env.instances.length, 1, "sound.ts and comboAudio.ts must share a single AudioContext");
  assert.equal(env.audioSession.type, "playback", "navigator.audioSession.type should be set to playback");
  assert.ok(env.instances[0].oscillators.length >= 10, "all tones scheduled on shared context");
}

// 2) Suspended state: waits for resume() to resolve before creating oscillators
{
  AudioMod.__resetAudioForTest();
  const env = makeMockEnv("suspended");
  AudioMod.playOkSound();
  assert.equal(env.instances.length, 1);
  const ac = env.instances[0];
  assert.equal(ac.resumeCalls, 2); // 2 tones in playOkSound
  assert.equal(ac.oscillators.length, 0, "must NOT schedule oscillators while still suspended");

  ac.resolveResume();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(ac.state, "running");
  assert.equal(ac.oscillators.length, 2, "schedules oscillators once resume() resolves to running");
}

// 3) iOS interrupted state: also waits for resume() to resolve to running
{
  AudioMod.__resetAudioForTest();
  const env = makeMockEnv("interrupted");
  AudioMod.playComboHitSound(30, "fever");
  const ac = env.instances[0];
  assert.equal(ac.resumeCalls, 1);
  assert.equal(ac.oscillators.length, 0, "must NOT schedule while interrupted");

  ac.resolveResume();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(ac.oscillators.length, 2, "schedules fever main + shimmer after resume from interrupted");
}

// 4) Closed state: recreates a fresh AudioContext
{
  AudioMod.__resetAudioForTest();
  const env = makeMockEnv("running");
  AudioMod.playKeySound();
  assert.equal(env.instances.length, 1);
  env.instances[0].state = "closed";

  AudioMod.playOkSound();
  assert.equal(env.instances.length, 2, "closed AudioContext should be recreated");
  assert.equal(env.instances[1].oscillators.length, 2);
}

// 5) unlockAudio plays 1-sample silent buffer once and becomes O(1) no-op when running + unlocked
{
  AudioMod.__resetAudioForTest();
  const env = makeMockEnv("suspended");
  AudioMod.unlockAudio();
  const ac = env.instances[0];
  assert.equal(ac.resumeCalls, 1);
  assert.equal(ac.bufferSources.length, 1);
  assert.equal(ac.bufferSources[0].buffer.len, 1);
  assert.equal(ac.bufferSources[0].started, 0);

  ac.resolveResume();
  await new Promise((r) => setTimeout(r, 10));
  // Subsequent unlockAudio calls while running & unlocked must be O(1) no-ops
  AudioMod.unlockAudio();
  AudioMod.unlockAudio();
  assert.equal(ac.bufferSources.length, 1, "does not allocate extra buffer sources once unlocked and running");
  assert.equal(ac.resumeCalls, 1, "does not call resume again once running");
}

// 6) Missing AudioContext environment does not throw
{
  AudioMod.__resetAudioForTest();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {},
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {},
  });
  AudioMod.unlockAudio();
  AudioMod.playKeySound();
  AudioMod.playOkSound();
  AudioMod.playBadSound();
  AudioMod.playComboSound();
  AudioMod.playFanfareSound();
  AudioMod.playComboHitSound(10, "hot");
  AudioMod.playFeverTriggerSound();
  AudioMod.playComboBreakSound();
}

// 7) setAudioEnabled(false) releases iOS audioSession to ambient, suspends AudioContext, and blocks playback while muted
{
  AudioMod.__resetAudioForTest();
  const env = makeMockEnv("running");
  AudioMod.playOkSound();
  assert.equal(env.instances.length, 1);
  assert.equal(env.audioSession.type, "playback");
  const ac = env.instances[0];
  const oscBefore = ac.oscillators.length;

  AudioMod.setAudioEnabled(false);
  assert.equal(env.audioSession.type, "ambient", "mute must release audioSession back to ambient");
  assert.equal(ac.suspendCalls, 1, "mute must suspend active AudioContext");
  assert.equal(ac.state, "suspended");

  AudioMod.unlockAudio();
  AudioMod.playOkSound();
  AudioMod.playComboHitSound(5, "warm");
  assert.equal(env.audioSession.type, "ambient", "calls while muted must not switch audioSession back to playback");
  assert.equal(ac.resumeCalls, 0, "calls while muted must not resume AudioContext");
  assert.equal(ac.oscillators.length, oscBefore, "calls while muted must not schedule oscillators");

  // Starting muted never even creates an AudioContext
  AudioMod.__resetAudioForTest();
  const env2 = makeMockEnv("running");
  AudioMod.setAudioEnabled(false);
  AudioMod.unlockAudio();
  AudioMod.playOkSound();
  AudioMod.playComboHitSound(1, "idle");
  assert.equal(env2.instances.length, 0, "muted start must never allocate AudioContext");
  assert.equal(env2.audioSession.type, "ambient", "muted start must leave audioSession ambient");

  // Re-enabling restores normal playback
  AudioMod.setAudioEnabled(true);
  AudioMod.playOkSound();
  assert.equal(env2.instances.length, 1);
  assert.equal(env2.audioSession.type, "playback");
  assert.equal(env2.instances[0].oscillators.length, 2);
}

// 8) Independent BGM AudioSession refcount, procedural dungeon BGM lifecycle, and haptics
{
  // 8a. BGM works while SFX is muted, and releases audioSession immediately when stopped
  AudioMod.stopArenaBgm();
  AudioMod.__resetAudioForTest();
  const env = makeMockEnv("running", { withBiquadFilter: false });
  AudioMod.setAudioEnabled(false);
  AudioMod.unlockAudio(true);
  AudioMod.setBgmAudioActive(true);
  let ran = false;
  AudioMod.withBgmAudioContext((ac) => {
    ran = true;
    assert.ok(ac);
  });
  assert.equal(ran, true, "withBgmAudioContext must run when bgmAudioActive is true even if SFX is muted");
  assert.equal(env.audioSession.type, "playback");
  const ac = env.instances[0];
  AudioMod.setBgmAudioActive(false);
  assert.equal(env.audioSession.type, "ambient", "turning BGM off while SFX is muted must release audioSession");
  assert.equal(ac.suspendCalls, 1, "turning BGM off while SFX is muted must suspend AudioContext");

  // 8b. arenaAudio start/update/stop without createBiquadFilter
  AudioMod.__resetAudioForTest();
  const envNoFilter = makeMockEnv("running", { withBiquadFilter: false });
  AudioMod.setAudioEnabled(false);
  AudioMod.startArenaBgm({ zoneIndex: 0, intensity: "normal" });
  assert.equal(AudioMod.isArenaBgmPlaying(), true);
  assert.equal(envNoFilter.audioSession.type, "playback");
  assert.equal(envNoFilter.instances[0].oscillators.length, 2); // droneRoot + droneFifth
  AudioMod.updateArenaBgm({ zoneIndex: 2, intensity: "high" });
  AudioMod.updateArenaBgm({ zoneIndex: 1, intensity: "standby" });
  AudioMod.stopArenaBgm();
  assert.equal(AudioMod.isArenaBgmPlaying(), false);
  assert.equal(envNoFilter.audioSession.type, "ambient");
  assert.equal(envNoFilter.instances[0].suspendCalls, 1);

  // 8c. arenaAudio start/update/stop with createBiquadFilter
  AudioMod.__resetAudioForTest();
  const envFilter = makeMockEnv("running", { withBiquadFilter: true });
  AudioMod.setAudioEnabled(false);
  AudioMod.startArenaBgm({ zoneIndex: 1, intensity: "normal" });
  assert.equal(AudioMod.isArenaBgmPlaying(), true);
  assert.equal(envFilter.instances[0].filters.length, 1);
  assert.equal(envFilter.instances[0].filters[0].type, "lowpass");
  AudioMod.updateArenaBgm({ zoneIndex: 3, intensity: "high" });
  AudioMod.stopArenaBgm();
  assert.equal(AudioMod.isArenaBgmPlaying(), false);
  assert.equal(envFilter.audioSession.type, "ambient");

  // 8d. haptics patterns, toggle, override, and safe iOS no-op
  const vibCalls = [];
  AudioMod.__resetHapticsForTest();
  makeMockEnv("running", { vibrate: (p) => vibCalls.push(p) });
  AudioMod.triggerHaptic("key");
  AudioMod.triggerHaptic("crit");
  assert.deepEqual(vibCalls, [10, [16, 22, 26]]);
  AudioMod.setHapticEnabled(false);
  AudioMod.triggerHaptic("hit");
  assert.equal(vibCalls.length, 2, "disabled haptics must suppress vibration");
  AudioMod.triggerHaptic("hit", true);
  assert.deepEqual(vibCalls[2], 14, "explicit overrideEnabled=true must trigger vibration");

  // Missing navigator.vibrate (iOS Safari) does not throw
  AudioMod.__resetHapticsForTest();
  makeMockEnv("running", {});
  AudioMod.triggerHaptic("ult");
}

console.log("SOUND ALL OK");
