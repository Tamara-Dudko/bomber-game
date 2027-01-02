import { describe, it, expect } from "vitest";
import { loadValue, saveValue } from "./storage.js";

function memoryStore(initial = {}) {
  const data = { ...initial };
  const store = {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v); },
  };
  return { data, get: () => store };
}

const blocked = () => { throw new Error("SecurityError"); };

describe("storage", () => {
  it("round-trips a value under a prefixed key", () => {
    const { data, get } = memoryStore();
    saveValue("muted", true, get);
    expect(data["bomber.muted"]).toBe("true");
    expect(loadValue("muted", false, get)).toBe(true);
  });

  it("returns the fallback for a missing or corrupt value", () => {
    expect(loadValue("muted", false, memoryStore().get)).toBe(false);
    expect(loadValue("muted", false, memoryStore({ "bomber.muted": "{oops" }).get)).toBe(false);
  });

  it("survives blocked storage", () => {
    expect(loadValue("muted", false, blocked)).toBe(false);
    expect(() => saveValue("muted", true, blocked)).not.toThrow();
  });
});
