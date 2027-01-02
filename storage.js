const PREFIX = "bomber.";

// Even reading window.localStorage can throw, so the getter runs inside try.
const browserStore = () => globalThis.localStorage;

export function loadValue(key, fallback, getStore = browserStore) {
  try {
    const raw = getStore().getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveValue(key, value, getStore = browserStore) {
  try {
    getStore().setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Blocked or full storage: the value lasts for this session only.
  }
}
