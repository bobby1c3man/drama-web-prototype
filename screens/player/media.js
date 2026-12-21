// Playback for the player: one shared <video> for the whole visit (a sound-on choice survives episode changes, iPhone included), each clip streamed from its URL so the first frame shows as its bytes arrive, switched to a whole-clip blob when a seek needs it on a server without range requests (and loaded as a blob outright where streaming fails, as in Safari there), a metadata-only preload of the next clip, a timer stand-in when a clip cannot play, and the session's sound choice.

const SOUND_KEY = 'drama-proto-sound';
const VIRTUAL_LENGTH = 12; // seconds, the length of the placeholder clips
const CACHE_MAX = 3;
const STREAM_WAIT = 4000; // ms without metadata before a streamed clip falls back to a blob
let streamOk = true; // false once streaming failed in this visit: blobs from then on
let rangesOk = null; // whether this server lets a streamed clip seek (null until a clip has told us)

/** True once the visitor turned sound on in this session. */
export function soundWanted() {
  try { return sessionStorage.getItem(SOUND_KEY) === 'on'; } catch { return false; }
}

export function setSoundWanted(on) {
  try { sessionStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch { /* private mode: this page only */ }
}

let shared = null;
/** The one video element every player instance uses. */
export function sharedVideo() {
  if (shared) return shared;
  const v = document.createElement('video');
  v.className = 'pl-video';
  v.muted = true;
  v.defaultMuted = true;
  v.setAttribute('muted', '');
  v.setAttribute('playsinline', '');
  v.setAttribute('webkit-playsinline', '');
  v.setAttribute('disableremoteplayback', '');
  v.setAttribute('disablepictureinpicture', '');
  v.preload = 'auto';
  shared = v;
  return v;
}

let preloader = null;
/** Ask for the next clip's metadata only (null clears it). Never called for a locked episode. */
export function preloadNext(url) {
  if (!preloader) {
    preloader = document.createElement('video');
    preloader.muted = true;
    preloader.preload = 'metadata';
  }
  const want = url ? new URL(url, location.href).href : '';
  if (preloader.src === want) return;
  if (want) preloader.src = want;
  else { preloader.removeAttribute('src'); preloader.load(); }
}

// Whole-clip blobs, newest last; the clip in use is never evicted.
const blobs = new Map(); // url -> {promise, objectUrl}
let inUse = null;

/** The clip URL the shared video holds now (null when cleared or on the timer stand-in). */
export function currentClip() {
  return shared && shared.getAttribute('src') ? inUse : null;
}

function evict() {
  for (const [url, entry] of blobs) {
    if (blobs.size <= CACHE_MAX) break;
    if (url === inUse || !entry.objectUrl) continue;
    URL.revokeObjectURL(entry.objectUrl);
    blobs.delete(url);
  }
}

/** Fetch a clip whole and return an object URL for it (cached). Rejects on a network or HTTP error. */
export function loadClip(url) {
  const hit = blobs.get(url);
  if (hit) {
    blobs.delete(url);
    blobs.set(url, hit);
    return hit.promise;
  }
  const entry = { objectUrl: null, promise: null };
  entry.promise = fetch(url).then((r) => {
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.blob();
  }).then((b) => {
    entry.objectUrl = URL.createObjectURL(b);
    return entry.objectUrl;
  }).catch((e) => {
    blobs.delete(url);
    throw e;
  });
  blobs.set(url, entry);
  evict();
  return entry.promise;
}

/**
 * Playback over the shared video, with a timer stand-in when the clip cannot load or decode.
 * cb: {onTime(t), onEnded(), onPlaying(), onPause(), onMeta(duration), onVolume(muted), onVirtual(reason)}.
 */
export class Playback {
  constructor(cb = {}) {
    this.cb = { onTime() {}, onEnded() {}, onPlaying() {}, onPause() {}, onMeta() {}, onVolume() {}, onVirtual() {}, ...cb };
    this.video = sharedVideo();
    this.ac = new AbortController();
    this.token = 0;
    this.rate = 1;
    this.virtual = null; // {t, start, playing, duration}
    this.vTimer = null;
    const v = this.video;
    const on = (type, fn) => v.addEventListener(type, fn, { signal: this.ac.signal });
    on('timeupdate', () => { if (!this.virtual && this.pendingSeek == null) this.cb.onTime(v.currentTime); });
    on('ended', () => { if (!this.virtual) this.cb.onEnded(); });
    on('playing', () => { if (!this.virtual) this.cb.onPlaying(); });
    on('pause', () => { if (!this.virtual) this.cb.onPause(); });
    on('loadedmetadata', () => { if (!this.virtual) this.cb.onMeta(v.duration); });
    on('volumechange', () => this.cb.onVolume(v.muted));
    on('error', () => {
      const src = v.getAttribute('src');
      if (!src) return; // a cleared source, not a failure
      if (this.stream && src === this.stream.url) { this.fallBack(this.stream); return; } // streaming failed: fetch the clip whole instead
      this.toVirtual('media-error', !v.paused || this.wantPlay);
    });
  }

  get currentTime() {
    const s = this.virtual;
    if (!s) return this.pendingSeek != null ? this.pendingSeek : (this.video.currentTime || 0);
    return s.playing ? s.t + ((performance.now() - s.start) / 1000) * this.rate : s.t;
  }

  get duration() { return this.virtual ? this.virtual.duration : this.video.duration; }
  get paused() { return this.virtual ? !this.virtual.playing : this.video.paused; }
  get muted() { return this.video.muted; }
  get isVirtual() { return !!this.virtual; }

  /** The fraction of the clip that is loaded (0 to 1). */
  bufferedRatio() {
    if (this.virtual) return 1;
    const v = this.video;
    const d = v.duration;
    if (!(d > 0) || !v.buffered || !v.buffered.length) return 0;
    return Math.min(1, v.buffered.end(v.buffered.length - 1) / d);
  }

  /** Load a clip and (by default) play it. Resolves {ok, muted, blocked, stale, virtual}. */
  async load({ clip, poster, startAt = 0, autoplay = true, wantSound = false }) {
    const my = ++this.token;
    this.stopVirtual();
    clearTimeout(this.streamTimer);
    this.pendingSeek = null;
    const v = this.video;
    this.wantPlay = autoplay;
    if (poster) v.poster = poster; else v.removeAttribute('poster');
    if (!clip) return this.toVirtual('no-clip', autoplay);
    let src;
    const cached = blobs.get(clip);
    // A start past 0 on a server that cannot seek a stream (or before we know) takes the blob: a stream there can only start at 0.
    if (streamOk && !(cached && cached.objectUrl) && !(startAt > 0 && rangesOk !== true)) {
      // Stream: the first frame shows as soon as its bytes arrive (the clips are faststart), instead of after the whole file.
      src = new URL(clip, location.href).href;
      const s = { my, url: src, clip, startAt, autoplay, wantSound, failed: null };
      this.stream = s;
      this.streamTimer = setTimeout(() => { if (this.stream === s && s.my === this.token && v.readyState < 1) this.fallBack(s); }, STREAM_WAIT);
      v.addEventListener('loadedmetadata', () => {
        if (s.my !== this.token) return;
        const sk = v.seekable;
        rangesOk = !!(sk && sk.length && sk.end(sk.length - 1) > 0.5);
      }, { once: true, signal: this.ac.signal });
    } else {
      this.stream = null;
      try {
        src = await loadClip(clip);
      } catch (e) {
        if (my !== this.token) return { stale: true };
        console.warn('[player] clip did not load, using the poster with a clock:', e.message);
        return this.toVirtual('fetch-failed', autoplay);
      }
      if (my !== this.token) return { stale: true };
    }
    inUse = clip;
    if (v.getAttribute('src') !== src) v.src = src;
    v.defaultPlaybackRate = this.rate;
    v.playbackRate = this.rate;
    try { v.currentTime = startAt > 0 ? startAt : 0; } catch { /* before metadata some browsers refuse: set again below */ }
    if (startAt > 0 && v.readyState < 1) {
      v.addEventListener('loadedmetadata', () => {
        if (my === this.token && Math.abs(v.currentTime - startAt) > 0.5) { try { v.currentTime = startAt; } catch { /* ignore */ } }
      }, { once: true, signal: this.ac.signal });
    }
    if (!autoplay) return { ok: true, muted: v.muted };
    return this.play({ wantSound });
  }

  /** A streamed clip failed (or never sent its metadata): fetch it whole as a blob and carry on from the same point (once per stream). */
  fallBack(s) {
    if (!s || s.my !== this.token) return { ok: false, stale: true };
    if (s.failed) return s.failed;
    streamOk = false;
    clearTimeout(this.streamTimer);
    const v = this.video;
    const at = v.currentTime > 0 ? v.currentTime : s.startAt;
    console.warn('[player] streaming the clip failed here; loading it whole instead');
    s.failed = this.load({ clip: s.clip, poster: v.getAttribute('poster'), startAt: at, autoplay: s.autoplay || this.wantPlay, wantSound: s.wantSound });
    return s.failed;
  }

  /** Play; with sound when wanted and allowed, else muted. Never throws. */
  async play({ wantSound = !this.video.muted } = {}) {
    const my = this.token;
    this.wantPlay = true;
    if (this.virtual) {
      if (!this.virtual.playing) {
        this.virtual.start = performance.now();
        this.virtual.playing = true;
        this.cb.onPlaying();
      }
      return { ok: true, muted: this.video.muted, virtual: true };
    }
    const v = this.video;
    v.muted = !wantSound;
    try {
      await v.play();
      return { ok: true, muted: v.muted };
    } catch (e) {
      const name = e && e.name;
      if (my !== this.token) return { ok: false, stale: true }; // a newer load (or the blob fallback) took over
      if (name === 'NotSupportedError' && this.stream && v.getAttribute('src') === this.stream.url) return this.fallBack(this.stream);
      if (name === 'NotAllowedError' && !v.muted) {
        v.muted = true; // sound needs a fresh press here; keep the picture going
        try { await v.play(); return { ok: true, muted: true, soundBlocked: true }; } catch (e2) { return { ok: false, blocked: true, error: e2 }; }
      }
      if (name === 'AbortError') return { ok: false, aborted: true };
      if (name === 'NotSupportedError') return this.toVirtual('not-supported', true);
      return { ok: false, blocked: name === 'NotAllowedError', error: e };
    }
  }

  pause() {
    this.wantPlay = false;
    if (this.virtual) {
      if (this.virtual.playing) {
        this.virtual.t = this.currentTime;
        this.virtual.playing = false;
        this.cb.onPause();
      }
      return;
    }
    if (!this.video.paused) this.video.pause();
  }

  seek(t) {
    const target = Math.max(0, Number(t) || 0);
    if (this.virtual) {
      this.virtual.t = Math.min(target, this.virtual.duration);
      this.virtual.start = performance.now();
      this.cb.onTime(this.currentTime);
      return;
    }
    if (target > 0.05 && this.stream && this.stream.my === this.token && !this.canSeekStream()) { this.toBlob(target); return; }
    try { this.video.currentTime = target; } catch { /* not seekable yet */ }
  }

  /** Whether the streamed clip can seek where it is (a server with range requests). */
  canSeekStream() {
    const sk = this.video.seekable;
    return !!(sk && sk.length && sk.end(sk.length - 1) > 0.5);
  }

  /** A seek on a stream that cannot seek: load the clip whole (often from the cache by now), switch to it, and carry on at t. */
  async toBlob(t) {
    const s = this.stream;
    const v = this.video;
    const playing = !v.paused || this.wantPlay;
    this.pendingSeek = t;
    let src;
    try { src = await loadClip(s.clip); } catch (e) { if (this.stream === s) this.pendingSeek = null; console.warn('[player] could not switch to a seekable copy:', e.message); return; }
    if (s.my !== this.token || this.stream !== s) return;
    const at = this.pendingSeek;
    this.stream = null;
    this.pendingSeek = null;
    v.src = src;
    v.defaultPlaybackRate = this.rate;
    v.playbackRate = this.rate;
    try { v.currentTime = at; } catch { /* set again on metadata */ }
    v.addEventListener('loadedmetadata', () => { if (Math.abs(v.currentTime - at) > 0.5) { try { v.currentTime = at; } catch { /* ignore */ } } }, { once: true, signal: this.ac.signal });
    if (playing) this.play({ wantSound: !v.muted });
  }

  setRate(r) {
    if (this.virtual) {
      this.virtual.t = this.currentTime;
      this.virtual.start = performance.now();
    }
    this.rate = r;
    this.video.playbackRate = r;
  }

  /** Mute or unmute at once (call inside the press handler so phones allow sound). */
  setMuted(m) {
    this.video.muted = !!m;
    if (!m) this.video.removeAttribute('muted');
  }

  /** Switch to the timer stand-in: the poster stays, the clock runs, the episode still ends. */
  toVirtual(reason, playing) {
    const v = this.video;
    this.stopVirtual();
    try { v.pause(); } catch { /* ignore */ }
    v.removeAttribute('src');
    try { v.load(); } catch { /* ignore */ }
    this.virtual = { t: 0, start: performance.now(), playing: false, duration: VIRTUAL_LENGTH };
    this.cb.onVirtual(reason);
    this.cb.onMeta(VIRTUAL_LENGTH);
    this.vTimer = setInterval(() => {
      const s = this.virtual;
      if (!s || !s.playing) return;
      const t = this.currentTime;
      this.cb.onTime(Math.min(t, s.duration));
      if (t >= s.duration) {
        s.t = s.duration;
        s.playing = false;
        this.cb.onEnded();
      }
    }, 200);
    if (playing) return this.play();
    return { ok: true, muted: v.muted, virtual: true };
  }

  stopVirtual() {
    clearInterval(this.vTimer);
    this.vTimer = null;
    this.virtual = null;
  }

  /** Detach this instance; keepMedia leaves the clip playing for the next instance (a layout change). */
  destroy({ keepMedia = false } = {}) {
    this.ac.abort();
    this.token++;
    clearInterval(this.vTimer);
    clearTimeout(this.streamTimer);
    this.vTimer = null;
    this.stream = null;
    if (keepMedia) return;
    const v = this.video;
    try { v.pause(); } catch { /* ignore */ }
    v.removeAttribute('src');
    try { v.load(); } catch { /* ignore */ }
    v.remove(); // out of the old player's tree, so that page can be collected; the next player appends it again
    inUse = null;
    preloadNext(null);
  }
}
