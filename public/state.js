// state.js — Reactive state management
export class State {
  constructor(initial = {}) {
    this.data = { ...initial };
    this.listeners = new Map(); // key -> Set<callback>
  }

  get(key) {
    return key ? this.data[key] : this.data;
  }

  set(key, value) {
    const old = this.data[key];
    this.data[key] = value;
    this.notify(key, value, old);
    return value;
  }

  merge(key, partial) {
    const current = this.data[key] || {};
    this.set(key, { ...current, ...partial });
  }

  subscribe(key, callback) {
    if (!this.listeners.has(key)) this.listeners.set(key, new Set());
    this.listeners.get(key).add(callback);
    return () => this.listeners.get(key)?.delete(callback);
  }

  notify(key, value, old) {
    this.listeners.get(key)?.forEach(cb => cb(value, old));
    this.listeners.get('*')?.forEach(cb => cb(key, value, old));
  }

  // Computed/derived state
  computed(key, fn, deps = []) {
    const compute = () => fn(this.get(key), this.data);
    let value = compute();
    const unsubs = deps.map(d => this.subscribe(d, () => {
      const newVal = compute();
      if (newVal !== value) { value = newVal; this.notify(key, value); }
    }));
    return {
      get: () => value,
      subscribe: (cb) => this.subscribe(key, cb),
      destroy: () => unsubs.forEach(u => u()),
    };
  }
}

// Global app state
export const appState = new State({
  // Filled from the server after sign-in; never a made-up name.
  user: null,
  currentView: 'dashboard',
  sidebarOpen: false,
  loading: new Set(),
  toasts: [],
  modals: [],
  searchQuery: '',
  searchResults: [],
  chat: { sessions: [], currentSession: null, messages: [], streaming: false },
  projects: [],
  tasks: [],
  notes: [],
  events: [],
  providers: [],
  settings: {},
});

// Helpers
export function setLoading(key, loading) {
  const set = new State(appState.get('loading') || new Set());
  if (loading) set.add(key); else set.delete(key);
  appState.set('loading', set);
}

export function isLoading(key) {
  return appState.get('loading')?.has(key);
}