// Prototype store kept in localStorage under 'drama-proto-v1' (in memory when storage is missing or throws, as in a sandboxed frame): get, set, update, subscribe, reset, setOverride (the panel's layout switches), persistent, and track (the event log the panel shows).
import { DEFAULT_OVERRIDES, isOverrideValue, normalizeOverrides } from './variants.js';

export const KEY = 'drama-proto-v1';
const MAX_EVENTS = 300;
const REV = 2; // 2: the lock mark default became the padlock; a state saved before it held the old default, not a choice
// Prototype settings that survive a plain reset (the presenter's choices, not the visitor's state).
const KEEP_ON_RESET = ['variant', 'demoEpisodeSeconds', 'overrides'];

export function defaults() {
  return {
    email: null,
    entitlement: null, // {planId, since}
    coins: 0,
    progress: {}, // {[seriesId]: {ep, t}}
    unlocked: {}, // {[seriesId]: [ep, ...]}
    source: null, // {src, campaign, ad, landing}
    variant: 'velvet',
    demoEpisodeSeconds: null, // null = real length, 8 = demo
    events: [], // {name, t, props}
    rev: REV,
    overrides: { ...DEFAULT_OVERRIDES, deskPlayer: null }, // panel switches: {phonePlayer: null|'immersive'|'page', lockMark: 'max'|'padlock', appAtLock, deskPlayer: null|'split'|'column'}
  };
}

function clone(v) {
  return typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v));
}

/** The window's localStorage, or null (memory only) when there is no window (Node), no storage, or reading it throws (a sandboxed frame). */
export function defaultStorage(win = typeof window === 'undefined' ? undefined : window) {
  if (!win) return null;
  try {
    const s = win.localStorage;
    return s && typeof s.getItem === 'function' && typeof s.setItem === 'function' ? s : null;
  } catch {
    return null;
  }
}

/** Create a store. storage: a localStorage-like object (null for memory only); clock: () => ms; logger: console-like. */
export function createStore({ storage = defaultStorage(), clock = () => Date.now(), logger = console, key = KEY } = {}) {
  let saved = !!storage; // false once a write fails: the state then lives in memory for this page only
  let state = read();
  const subs = new Set();

  function read() {
    if (!storage) return defaults();
    try {
      const raw = storage.getItem(key);
      if (!raw) return defaults();
      const parsed = JSON.parse(raw);
      const next = { ...defaults(), ...(parsed && typeof parsed === 'object' ? parsed : {}) };
      if (!(parsed && parsed.rev >= 2)) { next.overrides = { ...next.overrides, lockMark: DEFAULT_OVERRIDES.lockMark }; next.rev = REV; }
      next.overrides = normalizeOverrides(next.overrides); // a saved state from before wave 2, or a partial one
      return next;
    } catch {
      return defaults();
    }
  }

  function write() {
    if (!storage) return;
    try { storage.setItem(key, JSON.stringify(state)); saved = true; } catch { saved = false; /* private mode, a sandbox, or full: keep in memory */ }
  }

  /** Tell subscribers: fn(state, meta); meta is {} for a change and {reset: true, source} for a reset. */
  function emit(meta = {}) {
    const snap = clone(state);
    for (const fn of subs) {
      try { fn(snap, meta); } catch (e) { logger.error ? logger.error(e) : null; }
    }
  }

  const api = {
    get: () => clone(state),
    set(patch) {
      state = { ...state, ...clone(patch) };
      write();
      emit();
      return api.get();
    },
    update(fn) {
      return api.set(fn(api.get()) || {});
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    /** Set one panel override (validated): setOverride('lockMark', 'padlock'). */
    setOverride(key, value) {
      if (!isOverrideValue(key, value)) throw new Error(`setOverride: ${key} cannot be ${JSON.stringify(value)}`);
      return api.set({ overrides: { ...normalizeOverrides(state.overrides), [key]: value } });
    },
    /** True while the state reaches storage, so a reload keeps it; false when it lives in memory only. */
    persistent: () => !!storage && saved,
    /** A clean visitor (all: also the presenter settings). source says who asked ('panel', 'ad'); subscribers get {reset: true, source}. */
    reset({ all = false, source } = {}) {
      const next = defaults();
      if (!all) for (const k of KEEP_ON_RESET) next[k] = state[k];
      state = next;
      write();
      emit(source ? { reset: true, source } : { reset: true });
      return api.get();
    },
    track(name, props = {}, t) {
      const ev = { name, t: typeof t === 'number' ? t : clock(), props: { ...props } };
      const events = [...state.events, ev].slice(-MAX_EVENTS);
      state = { ...state, events };
      write();
      try { logger.info(`[track] ${name}`, ev.props); } catch { /* ignore */ }
      emit();
      return ev;
    },
  };
  return api;
}

// The app-wide store. Screens use these through ctx (ctx.state, ctx.track) or by import.
export const store = createStore();
export const get = store.get;
export const set = store.set;
export const update = store.update;
export const subscribe = store.subscribe;
export const reset = store.reset;
export const setOverride = store.setOverride;
export const persistent = store.persistent;
export const track = store.track;
