import { describe, it, expect } from "vitest";
import { createSfx, SOUNDS } from "./audio.js";

function fakeContext(state = "running") {
  const started = [];
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = (extra) => ({ connect() {}, ...extra });
  const source = () => node({ frequency: param(), start: (t) => started.push(t), stop() {} });
  const context = {
    state,
    currentTime: 0,
    sampleRate: 100,
    destination: {},
    gains: [],
    resume() { context.state = "running"; return Promise.resolve(); },
    createGain() { const g = node({ gain: param() }); context.gains.push(g); return g; },
    createOscillator: source,
    createBufferSource: source,
    createBiquadFilter: () => node({ frequency: param() }),
    createBuffer: (channels, length) => ({ getChannelData: () => new Float32Array(length) }),
  };
  return { context, started };
}

function memoryStore() {
  const data = {};
  const store = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  return () => store;
}

const make = (context, getStore = memoryStore()) => createSfx({ createContext: () => context, getStore });

describe("createSfx", () => {
  it("has the five game sounds", () => {
    expect(Object.keys(SOUNDS).sort()).toEqual(["blast", "bomb", "damage", "levelClear", "pickup"]);
  });

  it("stays silent until a user gesture unlocks audio", () => {
    const { context, started } = fakeContext("suspended");
    const sfx = make(context);
    sfx.play("bomb");
    expect(started).toHaveLength(0);
    sfx.unlock();
    sfx.play("bomb");
    expect(started).toHaveLength(1);
  });

  it("plays the sound of the very key press that unlocks audio", () => {
    const { context, started } = fakeContext("suspended");
    context.resume = () => new Promise(() => {});
    const sfx = make(context);
    sfx.unlock();
    sfx.play("bomb");
    expect(started).toHaveLength(1);
  });

  it("resumes an interrupted context", () => {
    const { context } = fakeContext("interrupted");
    make(context).unlock();
    expect(context.state).toBe("running");
  });

  it("plays every note of every sound", () => {
    const { context, started } = fakeContext();
    const sfx = make(context);
    sfx.unlock();
    for (const name of Object.keys(SOUNDS)) sfx.play(name);
    expect(started).toHaveLength(Object.values(SOUNDS).flat().length);
  });

  it("mutes, silences sounds already playing and remembers the choice", () => {
    const { context, started } = fakeContext();
    const store = memoryStore();
    const sfx = make(context, store);
    sfx.unlock();
    expect(sfx.toggleMute()).toBe(true);
    expect(context.gains[0].gain.value).toBe(0);
    sfx.play("blast");
    expect(started).toHaveLength(0);
    expect(make(context, store).isMuted()).toBe(true);
    expect(sfx.toggleMute()).toBe(false);
    expect(context.gains[0].gain.value).toBeGreaterThan(0);
  });

  it("does not throw without audio support", () => {
    const createContext = () => { throw new Error("no audio"); };
    const sfx = createSfx({ createContext, getStore: memoryStore() });
    expect(() => { sfx.unlock(); sfx.play("bomb"); sfx.toggleMute(); }).not.toThrow();
  });
});
