import { loadValue, saveValue } from "./storage.js";

const VOLUME = 0.25;

// Each note: [type, start Hz, end Hz, delay s, length s, level]
export const SOUNDS = {
  bomb:       [["sine", 220, 110, 0, 0.12, 0.8]],
  blast:      [["noise", 900, 120, 0, 0.45, 1]],
  pickup:     [["triangle", 660, 660, 0, 0.09, 0.7], ["triangle", 990, 990, 0.09, 0.14, 0.7]],
  damage:     [["square", 330, 90, 0, 0.35, 0.35]],
  // delayed so the last blast doesn't mask it
  levelClear: [523, 659, 784, 1047].map((hz, i) => ["triangle", hz, hz, 0.35 + i * 0.11, 0.2, 0.6]),
};

const browserContext = () => new (globalThis.AudioContext ?? globalThis.webkitAudioContext)();

export function createSfx({ createContext = browserContext, getStore } = {}) {
  let muted = loadValue("muted", false, getStore) === true;
  let context = null;
  let master = null;
  let noise = null;
  let resuming = false;

  function noiseBuffer() {
    if (!noise) {
      noise = context.createBuffer(1, Math.ceil(context.sampleRate * 0.5), context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return noise;
  }

  function playNote([type, from, to, delay, length, level]) {
    const start = context.currentTime + delay;
    const end = start + length;
    const gain = context.createGain();
    gain.gain.setValueAtTime(level, start);
    gain.gain.exponentialRampToValueAtTime(0.001, end);
    gain.connect(master);

    let source;
    let pitch;
    if (type === "noise") {
      source = context.createBufferSource();
      source.buffer = noiseBuffer();
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      source.connect(filter);
      filter.connect(gain);
      pitch = filter.frequency;
    } else {
      source = context.createOscillator();
      source.type = type;
      source.connect(gain);
      pitch = source.frequency;
    }
    pitch.setValueAtTime(from, start);
    pitch.exponentialRampToValueAtTime(to, end);
    source.start(start);
    source.stop(end);
  }

  // Sound is optional: nothing here may throw into the game loop.
  return {
    // Browsers keep audio off until a user gesture, so call this from input handlers.
    unlock() {
      try {
        if (!context) {
          context = createContext();
          master = context.createGain();
          master.gain.value = muted ? 0 : VOLUME;
          master.connect(context.destination);
        }
        // not only "suspended": Safari also has "interrupted"
        if (context.state !== "running" && context.state !== "closed") {
          resuming = true;
          const done = () => { resuming = false; };
          context.resume()?.then(done, done);
        }
      } catch {
        context?.close?.()?.catch(() => {});
        context = null;
      }
    },

    play(name) {
      // while resuming, schedule anyway so the first key press is heard
      if (muted || !context || (context.state !== "running" && !resuming)) return;
      try {
        SOUNDS[name]?.forEach(playNote);
      } catch {
        // ignore audio failures
      }
    },

    isMuted: () => muted,

    toggleMute() {
      muted = !muted;
      saveValue("muted", muted, getStore);
      if (master) master.gain.value = muted ? 0 : VOLUME;
      return muted;
    },
  };
}
