// Content and price data: loads data/series.json and data/pricing.json once (retrying a failed fetch) and answers series, rows, lock, next-episode, and price questions.
import { get as getStoreState } from './state.js';
import { retry } from './shell.js';

function episodeCount(season) {
  const e = season && season.episodes;
  if (Array.isArray(e)) return e.length;
  return Number(e) || 0;
}

/** Build the data API over loaded JSON. getState supplies the visitor state when a call passes none. */
export function createData({ series = [], pricing = {} } = {}, { getState = getStoreState } = {}) {
  const list = Array.isArray(series) ? series : [];
  const byId = new Map(list.map((s) => [s.id, s]));
  const plansList = Array.isArray(pricing.plans) ? pricing.plans : [];

  const api = {
    all: () => list.slice(),
    series: (id) => byId.get(id) || null,

    totalEpisodes(s) {
      if (!s || !Array.isArray(s.seasons)) return 0;
      return s.seasons.reduce((n, se) => n + episodeCount(se), 0);
    },

    /** {ep, season, index, total} for a global episode number, or null when out of range. */
    episodeInfo(s, ep) {
      const n = Number(ep);
      const total = api.totalEpisodes(s);
      if (!Number.isInteger(n) || n < 1 || n > total) return null;
      let left = n;
      for (const se of s.seasons) {
        const c = episodeCount(se);
        if (left <= c) return { ep: n, season: se.n, index: left, total };
        left -= c;
      }
      return null;
    },

    nextEpisode(s, ep) {
      const n = Number(ep) + 1;
      return n <= api.totalEpisodes(s) ? n : null;
    },

    firstLocked(s) {
      const n = (Number(s && s.freeEpisodes) || 0) + 1;
      return n <= api.totalEpisodes(s) ? n : null;
    },

    /** Locked when ep > freeEpisodes, unless there is an active entitlement or the episode is in state.unlocked[seriesId]. */
    isLocked(s, ep, state = getState()) {
      if (!s) return false;
      const n = Number(ep);
      if (n <= (Number(s.freeEpisodes) || 0)) return false;
      if (state && state.entitlement && state.entitlement.planId) return false;
      const open = state && state.unlocked && state.unlocked[s.id];
      if (Array.isArray(open) && open.map(Number).includes(n)) return false;
      return true;
    },

    /** Home rows: Featured first, then one row per genre in order of first appearance. */
    rows() {
      const rows = [];
      const featured = list.filter((s) => s.featured);
      if (featured.length) rows.push({ id: 'featured', title: 'Featured', items: featured });
      const genres = [];
      for (const s of list) for (const g of s.genres || []) if (!genres.includes(g)) genres.push(g);
      for (const g of genres) {
        rows.push({ id: 'genre-' + g.toLowerCase().replace(/[^a-z0-9]+/g, '-'), title: g, items: list.filter((s) => (s.genres || []).includes(g)) });
      }
      return rows;
    },

    /** Series with saved progress, latest first: [{series, ep, t}]. */
    inProgress(state = getState()) {
      const p = (state && state.progress) || {};
      return Object.entries(p)
        .map(([id, v]) => ({ series: byId.get(id), ep: v.ep, t: v.t || 0 }))
        .filter((x) => x.series)
        .sort((a, b) => b.t - a.t);
    },

    plans: () => plansList.slice(),
    plan: (id) => plansList.find((p) => p.id === id) || null,
    price(id) {
      const p = api.plan(id);
      return p && typeof p.price === 'number' ? p.price : null;
    },
    introPrice(id) {
      const p = api.plan(id);
      return p && p.intro && typeof p.intro.price === 'number' ? p.intro.price : null;
    },
    coins: () => pricing.coins || { note: 'Prices to be set', packs: [] },
    currency: () => pricing.currency || 'USD',
  };
  return api;
}

// Module-level instance, replaced by load().
let inst = createData();
let loading = null;

/**
 * Fetch both files once, each retried up to 3 times with a short backoff and a 10 s limit per try (a cold host after a publish).
 * Returns {ok, error?}; never throws, so a missing file shows a message instead of a blank page.
 */
export function load({ fetchFn = globalThis.fetch, base = 'data/', force = false, sleep, timeout = 10000 } = {}) {
  if (loading && !force) return loading;
  loading = (async () => {
    try {
      const get = (name) => retry(async () => {
        const r = await fetchFn(base + name);
        if (!r.ok) throw new Error(`${base}${name}: HTTP ${r.status}`);
        return r.json();
      }, { sleep, timeout });
      const [series, pricing] = await Promise.all([get('series.json'), get('pricing.json')]);
      inst = createData({ series, pricing });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  })();
  return loading;
}

export const all = () => inst.all();
export const series = (id) => inst.series(id);
export const rows = () => inst.rows();
export const totalEpisodes = (s) => inst.totalEpisodes(s);
export const episodeInfo = (s, ep) => inst.episodeInfo(s, ep);
export const nextEpisode = (s, ep) => inst.nextEpisode(s, ep);
export const firstLocked = (s) => inst.firstLocked(s);
export const isLocked = (s, ep, state) => inst.isLocked(s, ep, state);
export const inProgress = (state) => inst.inProgress(state);
export const plans = () => inst.plans();
export const plan = (id) => inst.plan(id);
export const price = (id) => inst.price(id);
export const introPrice = (id) => inst.introPrice(id);
export const coins = () => inst.coins();
export const currency = () => inst.currency();

/** The object screens get as ctx.data. */
export const dataApi = {
  load, all, series, rows, totalEpisodes, episodeInfo, nextEpisode, firstLocked, isLocked, inProgress,
  plans, plan, price, introPrice, coins, currency,
};
