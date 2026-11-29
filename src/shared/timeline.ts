// The timeline's edit model (Phase 0 plan, section 10): every edit is a pure function from one
// project to the next, so each one and its undo can be tested without a screen.
//
// Times are whole frames at the project's frame rate. A clip shows its media from frame `in` up
// to (not including) frame `out`, starting at timeline frame `at`.
//
// Two rules hold after every operation:
// - Only a crossfade overlaps on a track (stop 2d, docs/Plan_Phase2.md 2.4): a later clip starting
//   before an earlier one ends, never three clips at once and never one inside another
//   (project.ts overlapProblem). Dropping or moving clips onto others never covers them: the
//   clips from the landing point on move along to make room, by the same amount on every track,
//   so nothing drifts out of step. Only with Ctrl held (`overlap`) do they overlap instead.
// - Linked clips (a video clip and its own sound) are moved, trimmed, split and deleted together,
//   so they stay in sync: the same moment of the file plays at the same moment on the timeline in
//   both (`at - in` is the same). Their edges can differ (docs/Plan_SplitEdits.md): a clip's sound
//   can start before its picture (a J-cut) or carry on after it (an L-cut), made by trimming just
//   one of them (`only`) or by rolling the cut between two clips.
// A clip's level and fades (src/shared/mix.ts) go with it: a trim keeps its fades, shortened if the
// clip gets too short for them, and a split gives the fade-in to the first half and the fade-out
// to the second. Linked clips each have their own fades.
//
// There can be several tracks of each kind (src/shared/tracks.ts, docs/Plan_Phase2.md). Clips on a
// locked track, and clips whose linked partner is on one, are never changed by an edit, but they
// still move along when room is made or a gap is closed, so nothing drifts out of sync.
import { overlapProblem, type Project } from './project';
import { ensureTrack, maxTracks, trackAt, trackNumber, tracksOf } from './tracks';
import { splitEnvelopes, withRefit } from './envelopes';

export type Clip = Project['tracks'][number]['clips'][number];
export type Track = Project['tracks'][number];
export type TrackKind = Track['kind'];
type Media = Project['media'][number];

/** A picture placed on the timeline lasts this long at first. */
export const STILL_SECONDS = 5;
/** The longest a picture clip can be stretched to: 24 hours. */
const STILL_MAX_SECONDS = 24 * 3600;

export const fps = (p: Project) => p.settings.frameRate.num / p.settings.frameRate.den;
export const clipEnd = (c: Clip) => c.at + (c.out - c.in);
export const clipLength = (c: Clip) => c.out - c.in;
/** A clip's speed as a multiplier: 1 as recorded, 0.5 half speed (stop 2f). */
export const speedOf = (c: Clip) => (c.speed ?? 100) / 100;

/** How many frames of a media file there are, at the project's frame rate. */
export function mediaFrames(p: Project, m: Media): number {
  if (m.kind === 'image' || m.duration === null) return Math.round(STILL_MAX_SECONDS * fps(p));
  return Math.max(1, Math.floor(m.duration * fps(p) + 1e-6));
}

/** Whether a clip is a still picture, a title or a caption: no first or last frame, so it stretches as far as there's room. */
export function isStill(p: Project, c: Clip): boolean {
  return !!c.title || c.caption !== undefined || mediaOf(p, c)?.kind === 'image';
}

/**
 * Puts a new clip (made by `make`, given its id and where it lands) `length` frames long on a
 * track at `frame` (or the nearest clip edge there). Later clips move along to make room, as for
 * media. Nothing goes on a locked track.
 */
export function placeClip(p: Project, trackId: string, frame: number, length: number, make: (id: string, at: number) => Clip): { project: Project; clipId: string | null; at: number } {
  const track = p.tracks.find((t) => t.id === trackId);
  const onto = new Set([trackId]);
  const at = landingFrame(p, frame, new Set(), onto);
  if (!track || track.lock) return { project: p, clipId: null, at };
  const next = makeRoom(p, at, length, new Set(), onto);
  const clip = make(idMaker(next)(), at);
  return { project: { ...next, tracks: next.tracks.map((t) => (t.id === trackId ? { ...t, clips: sorted([...t.clips, clip]) } : t)) }, clipId: clip.id, at };
}

/** How long a media file is when first placed. */
export function placedFrames(p: Project, m: Media): number {
  return m.kind === 'image' ? Math.max(1, Math.round(STILL_SECONDS * fps(p))) : mediaFrames(p, m);
}

/** The frame after the last clip ends (0 for an empty timeline). */
export function timelineEnd(p: Project): number {
  let end = 0;
  for (const t of p.tracks) for (const c of t.clips) end = Math.max(end, clipEnd(c));
  return end;
}

export function findClip(p: Project, id: string): { track: Track; clip: Clip } | undefined {
  for (const track of p.tracks) {
    const clip = track.clips.find((c) => c.id === id);
    if (clip) return { track, clip };
  }
  return undefined;
}

export function allClips(p: Project): Clip[] {
  return p.tracks.flatMap((t) => t.clips);
}

export function mediaOf(p: Project, clip: Clip): Media | undefined {
  return p.media.find((m) => m.id === clip.media);
}

/** The clip on a track at a timeline frame. */
export function clipOn(track: Track | undefined, frame: number): Clip | undefined {
  return track?.clips.find((c) => c.at <= frame && frame < clipEnd(c));
}

/** Every clip on a track at a timeline frame, earliest first: two during a crossfade. */
export function clipsOn(track: Track | undefined, frame: number): Clip[] {
  return (track?.clips ?? []).filter((c) => c.at <= frame && frame < clipEnd(c)).sort((a, b) => a.at - b.at);
}

/**
 * Every other clip on a track, earliest first: lane 0 the first, third, fifth…, lane 1 the second,
 * fourth… Only neighbours can overlap, so a lane never has two clips at once, and two players (one
 * a lane) can play a track with its crossfades.
 */
export function laneClips(track: Track, lane: 0 | 1): Clip[] {
  return sorted(track.clips).filter((_, i) => i % 2 === lane);
}

/** Whether any of these clips overlaps another clip on its track. */
export function overlapsAny(p: Project, ids: Iterable<string>): boolean {
  for (const id of ids) {
    const f = findClip(p, id);
    if (f && f.track.clips.some((o) => o.id !== f.clip.id && o.at < clipEnd(f.clip) && f.clip.at < clipEnd(o))) return true;
  }
  return false;
}

/** Whether every track keeps the overlap rules: on a caption track, nothing overlaps at all (stop 3d). */
export function overlapsOk(p: Project): boolean {
  return p.tracks.every((t) => overlapProblem(t.clips) === null && (t.kind !== 'caption' || !anyOverlap(t.clips)));
}

/** Whether any two clips overlap. */
export function anyOverlap(clips: readonly Clip[]): boolean {
  const cs = sorted([...clips]);
  return cs.some((c, i) => i > 0 && c.at < clipEnd(cs[i - 1]));
}

/** The clip at a timeline frame on track 1 of a kind. */
export function clipAt(p: Project, kind: TrackKind, frame: number): Clip | undefined {
  return clipOn(trackAt(p, kind, 1), frame);
}

/** The pictures at a timeline frame, from the bottom layer up: picture track 1 first, hidden tracks left out. */
export function layersAt(p: Project, frame: number): { track: Track; clip: Clip }[] {
  const out: { track: Track; clip: Clip }[] = [];
  for (const track of tracksOf(p, 'video')) {
    if (track.hidden) continue;
    const clip = clipOn(track, frame);
    if (clip) out.push({ track, clip });
  }
  return out;
}

/** The ids, with each clip's linked partner added. */
export function withLinked(p: Project, ids: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    const found = findClip(p, id);
    if (!found) continue;
    out.add(id);
    if (found.clip.linkedTo && findClip(p, found.clip.linkedTo)) out.add(found.clip.linkedTo);
  }
  return out;
}

/** Whether a clip, or its linked partner, is on a locked track. */
function lockedGroup(p: Project, id: string): boolean {
  const found = findClip(p, id);
  if (!found) return false;
  if (found.track.lock) return true;
  const partner = found.clip.linkedTo ? findClip(p, found.clip.linkedTo) : undefined;
  return !!partner?.track.lock;
}

/** The ids with their linked partners, leaving out any clip that is (or whose partner is) on a locked track. */
export function editable(p: Project, ids: Iterable<string>): Set<string> {
  return new Set([...withLinked(p, ids)].filter((id) => !lockedGroup(p, id)));
}

/** "c1", "c2"… one more than the highest in use. */
function idMaker(p: Project): () => string {
  let max = 0;
  for (const c of allClips(p)) {
    const n = /^c(\d+)$/.exec(c.id);
    if (n) max = Math.max(max, Number(n[1]));
  }
  return () => `c${++max}`;
}

export const sorted = (clips: Clip[]) => [...clips].sort((a, b) => a.at - b.at);

/** Shortens a clip's fades if they don't fit it any more: the fade-out first, then the fade-in. */
export function fitFades(c: Clip): Clip {
  const len = clipLength(c);
  let next = c;
  if (next.fadeIn && next.fadeIn.frames > len) next = { ...next, fadeIn: { ...next.fadeIn, frames: len } };
  const room = len - (next.fadeIn?.frames ?? 0);
  if (next.fadeOut && next.fadeOut.frames > room) {
    const { fadeOut, ...rest } = next;
    next = room > 0 ? { ...rest, fadeOut: { ...fadeOut, frames: room } } : rest;
  }
  return next;
}

function mapClips(p: Project, f: (c: Clip, track: Track) => Clip | null): Project {
  return {
    ...p,
    tracks: p.tracks.map((t) => ({ ...t, clips: sorted(t.clips.map((c) => f(c, t)).filter((c): c is Clip => c !== null)) })),
  };
}

// ---- making room ----

/**
 * Where something dropped at `frame` lands: if it's in the middle of a clip (one not being
 * moved) on a track it goes on (`onto`, track ids; every track when not given), the nearer edge
 * of that clip, so nothing is ever split or covered by a drop.
 */
export function landingFrame(p: Project, frame: number, moving: ReadonlySet<string> = new Set(), onto?: ReadonlySet<string>): number {
  let at = Math.max(0, Math.round(frame));
  // Clips that overlap (a crossfade) count as one stretch, so nothing lands inside a crossfade.
  // (On each track on its own: only clips that really overlap join up, and ones that just touch
  // keep their cut as a place to land.)
  const merged: [number, number][] = [];
  for (const t of p.tracks.filter((x) => !onto || onto.has(x.id))) {
    const mine: [number, number][] = [];
    for (const c of sorted(t.clips.filter((x) => !moving.has(x.id)))) {
      const last = mine[mine.length - 1];
      if (last && c.at < last[1]) last[1] = Math.max(last[1], clipEnd(c));
      else mine.push([c.at, clipEnd(c)]);
    }
    merged.push(...mine);
  }
  for (let i = 0; i < 50; i++) {
    const inside = merged.find(([s, e]) => s < at && at < e);
    if (!inside) return at;
    at = at - inside[0] < inside[1] - at ? inside[0] : inside[1];
  }
  return at;
}

/**
 * Moves the clips from `at` on along, just far enough to leave `length` frames free at `at` on
 * the tracks being dropped onto. Every track moves by the same amount, so linked clips stay in
 * sync. `at` must not be inside a clip on those tracks (use landingFrame first).
 */
function makeRoom(p: Project, at: number, length: number, moving: ReadonlySet<string>, onto: ReadonlySet<string>): Project {
  let push = 0;
  for (const t of p.tracks.filter((x) => onto.has(x.id))) {
    const next = t.clips.filter((c) => !moving.has(c.id) && c.at >= at).reduce((m, c) => Math.min(m, c.at), Infinity);
    if (next < at + length) push = Math.max(push, at + length - next);
  }
  if (push === 0) return p;
  return mapClips(p, (c) => (!moving.has(c.id) && c.at >= at ? { ...c, at: c.at + push } : c));
}

// ---- adding ----

/** Frames each media file would take on the timeline, in order. */
export function placementLength(p: Project, mediaIds: string[]): number {
  return mediaIds.reduce((sum, id) => {
    const m = p.media.find((x) => x.id === id);
    return m && m.kind !== 'lut' ? sum + placedFrames(p, m) : sum;
  }, 0);
}

/** The kinds of track media files go on: pictures on a picture track, sound on a sound track. */
export function tracksFor(p: Project, mediaIds: string[]): Set<TrackKind> {
  const out = new Set<TrackKind>();
  for (const id of mediaIds) {
    const m = p.media.find((x) => x.id === id);
    // A LUT isn't a clip: it goes on clips and tracks (stop 3b).
    if (!m || m.kind === 'lut') continue;
    if (m.kind !== 'audio') out.add('video');
    if (m.kind !== 'image' && m.audio) out.add('audio');
  }
  return out;
}

/** The ids of the tracks with this number that media files would go on (those that exist yet). */
function placementTracks(p: Project, mediaIds: string[], number: number): Set<string> {
  const out = new Set<string>();
  for (const kind of tracksFor(p, mediaIds)) {
    const t = trackAt(p, kind, number);
    if (t) out.add(t.id);
  }
  return out;
}

/** Whether media dropped on track `number` would go on a locked track. */
export function placementLocked(p: Project, mediaIds: string[], number: number): boolean {
  return [...tracksFor(p, mediaIds)].some((kind) => !!trackAt(p, kind, number)?.lock);
}

/**
 * Places media files one after another from `frame` (or the nearest clip edge), on the tracks
 * with this number: picture track 2 and sound track 2, say, which are added if they aren't there
 * yet. A video's own sound goes on the sound track, linked to its picture. Later clips move along
 * to make room. Nothing is placed on a locked track.
 */
export function insertMedia(p: Project, mediaIds: string[], frame: number, number = 1, overlap = false): { project: Project; clipIds: string[]; at: number; overlapped?: boolean } {
  if (overlap) {
    // Ctrl: the new clips go exactly there, overlapping what's there as crossfades, if the overlap
    // rules allow it (otherwise they make room, as usual).
    const r = insertMediaAt(p, mediaIds, Math.max(0, Math.round(frame)), number, false);
    if (r.clipIds.length && overlapsOk(r.project)) return { ...r, overlapped: overlapsAny(r.project, r.clipIds) };
    return insertMedia(p, mediaIds, frame, number);
  }
  const n = Math.min(maxTracks('video'), Math.max(1, Math.round(number)));
  const at = landingFrame(p, frame, new Set(), placementTracks(p, mediaIds, n));
  return insertMediaAt(p, mediaIds, at, number, true);
}

function insertMediaAt(p: Project, mediaIds: string[], at: number, number: number, room: boolean): { project: Project; clipIds: string[]; at: number } {
  const n = Math.min(maxTracks('video'), Math.max(1, Math.round(number)));
  const items = mediaIds.map((id) => p.media.find((m) => m.id === id)).filter((m): m is Media => !!m && m.kind !== 'lut');
  if (items.length === 0 || placementLocked(p, mediaIds, n)) return { project: p, clipIds: [], at };
  let next = p;
  const target: Partial<Record<TrackKind, string>> = {};
  for (const kind of tracksFor(p, mediaIds)) {
    const r = ensureTrack(next, kind, n)!;
    next = r.project;
    target[kind] = r.track.id;
  }
  const total = items.reduce((s, m) => s + placedFrames(p, m), 0);
  if (room) next = makeRoom(next, at, total, new Set(), new Set(Object.values(target)));
  const newId = idMaker(next);
  const added: { kind: TrackKind; clip: Clip }[] = [];
  let pos = at;
  for (const m of items) {
    const length = placedFrames(p, m);
    const picture = m.kind !== 'audio';
    const sound = m.kind !== 'image' && !!m.audio;
    const v = picture ? newId() : null;
    const a = sound ? newId() : null;
    if (v) added.push({ kind: 'video', clip: { id: v, media: m.id, in: 0, out: length, at: pos, ...(a ? { linkedTo: a } : {}) } });
    if (a) added.push({ kind: 'audio', clip: { id: a, media: m.id, in: 0, out: length, at: pos, ...(v ? { linkedTo: v } : {}) } });
    pos += length;
  }
  next = {
    ...next,
    tracks: next.tracks.map((t) => (t.id === target.video || t.id === target.audio ? { ...t, clips: sorted([...t.clips, ...added.filter((x) => target[x.kind] === t.id).map((x) => x.clip)]) } : t)),
  };
  return { project: next, clipIds: added.map((x) => x.clip.id), at };
}

// ---- moving ----

/**
 * How many tracks up (+) or down (-) clips can move together: as far as asked, but so that every
 * clip stays within tracks 1 to 10 of its kind (1 to 4 for captions). 0 if any would land on a locked track.
 */
export function trackShiftFor(p: Project, ids: Iterable<string>, by: number): number {
  const moving = withLinked(p, ids);
  let shift = Math.round(by);
  const numbers: { kind: TrackKind; n: number }[] = [];
  for (const t of p.tracks) if (t.clips.some((c) => moving.has(c.id))) numbers.push({ kind: t.kind, n: trackNumber(p, t) });
  if (numbers.length === 0) return 0;
  const low = Math.min(...numbers.map((x) => x.n));
  const room = Math.min(...numbers.map((x) => maxTracks(x.kind) - x.n));
  shift = Math.min(room, Math.max(1 - low, shift));
  if (shift !== 0 && numbers.some((x) => trackAt(p, x.kind, x.n + shift)?.lock)) return 0;
  return shift;
}

/**
 * Moves clips (and their linked partners) together by `delta` frames, keeping their spacing, and
 * `tracks` tracks up or down (each clip among its own kind: a picture from track 1 to 2 takes its
 * sound from sound track 1 to 2), adding tracks if needed. Where they land in the middle of
 * another clip, they go to its nearer edge; clips from there on move along to make room. Clips on
 * locked tracks don't move. Returns where the first moved clip landed.
 */
export function moveClips(p: Project, ids: Iterable<string>, delta: number, tracks = 0, overlap = false): { project: Project; at: number; moved: boolean; overlapped?: boolean } {
  if (overlap) {
    // Ctrl: the clips go where they're dropped, overlapping their neighbours as crossfades. Where
    // that would break the overlap rules (inside another clip, or three at once), the nearest place
    // that keeps them; with none near, they make room as usual.
    const ids2 = [...ids];
    for (let d = 0; d <= OVERLAP_SEARCH; d++) {
      for (const sign of d === 0 ? [1] : [1, -1]) {
        const r = moveClipsTo(p, ids2, Math.round(delta) + sign * d, tracks);
        if (r && overlapsOk(r.project)) return { ...r, overlapped: overlapsAny(r.project, editable(p, ids2)) };
      }
    }
    return moveClips(p, ids2, delta, tracks);
  }
  const r = movePlain(p, ids, delta, tracks);
  return overlapsOk(r.project) ? r : { project: p, at: r.at, moved: false };
}

/** How far (frames) a Ctrl-drop looks either way for a place the overlap rules allow. */
const OVERLAP_SEARCH = 600;

/** The clips moved by exactly `delta` frames (and `tracks` tracks), with nothing making room. Null if they'd go before frame 0. */
function moveClipsTo(p: Project, ids: Iterable<string>, delta: number, tracks: number): { project: Project; at: number; moved: boolean } | null {
  const moving = editable(p, ids);
  const clips = allClips(p).filter((c) => moving.has(c.id));
  if (clips.length === 0) return null;
  const start = Math.min(...clips.map((c) => c.at));
  if (start + delta < 0) return null;
  const next = mapClips(liftToTracks(p, moving, tracks), (c) => (moving.has(c.id) ? { ...c, at: c.at + delta } : c));
  return { project: next, at: start + delta, moved: !sameTimeline(p, next) };
}

/** The clips (with their partners) onto the tracks `shift` up or down, at the same times, adding tracks as needed. */
function liftToTracks(p: Project, moving: ReadonlySet<string>, by: number): Project {
  const shiftTracks = trackShiftFor(p, moving, by);
  if (shiftTracks === 0) return p;
  let next = p;
  const dest = new Map<string, string>();
  for (const t of p.tracks) {
    if (!t.clips.some((c) => moving.has(c.id))) continue;
    const r = ensureTrack(next, t.kind, trackNumber(p, t) + shiftTracks)!;
    next = r.project;
    dest.set(t.id, r.track.id);
  }
  const lifted = new Map<string, Clip[]>();
  for (const t of p.tracks) for (const c of t.clips) if (moving.has(c.id)) lifted.set(dest.get(t.id)!, [...(lifted.get(dest.get(t.id)!) ?? []), c]);
  return { ...next, tracks: next.tracks.map((t) => ({ ...t, clips: sorted([...t.clips.filter((c) => !moving.has(c.id)), ...(lifted.get(t.id) ?? [])]) })) };
}

function movePlain(p: Project, ids: Iterable<string>, delta: number, tracks = 0): { project: Project; at: number; moved: boolean } {
  const moving = editable(p, ids);
  const clips = allClips(p).filter((c) => moving.has(c.id));
  if (clips.length === 0) return { project: p, at: 0, moved: false };
  const start = Math.min(...clips.map((c) => c.at));
  const end = Math.max(...clips.map(clipEnd));
  // First onto their new tracks, at the same times; then along the timeline.
  let next = p;
  const shiftTracks = trackShiftFor(p, moving, tracks);
  if (shiftTracks !== 0) {
    const dest = new Map<string, string>();
    for (const t of p.tracks) {
      if (!t.clips.some((c) => moving.has(c.id))) continue;
      const r = ensureTrack(next, t.kind, trackNumber(p, t) + shiftTracks)!;
      next = r.project;
      dest.set(t.id, r.track.id);
    }
    const lifted = new Map<string, Clip[]>();
    for (const t of p.tracks) for (const c of t.clips) if (moving.has(c.id)) lifted.set(dest.get(t.id)!, [...(lifted.get(dest.get(t.id)!) ?? []), c]);
    next = { ...next, tracks: next.tracks.map((t) => ({ ...t, clips: sorted([...t.clips.filter((c) => !moving.has(c.id)), ...(lifted.get(t.id) ?? [])]) })) };
  }
  const onto = new Set(next.tracks.filter((t) => t.clips.some((c) => moving.has(c.id))).map((t) => t.id));
  const at = landingFrame(next, Math.max(0, start + Math.round(delta)), moving, onto);
  const shift = at - start;
  next = makeRoom(next, at, end - start, moving, onto);
  next = mapClips(next, (c) => (moving.has(c.id) ? { ...c, at: c.at + shift } : c));
  return { project: next, at, moved: next !== p && !sameTimeline(p, next) };
}

// ---- trimming ----

/** Which edge of a clip is being trimmed. */
export type Edge = 'start' | 'end';

export interface TrimOptions {
  /** Trim just this clip, not its linked partner (a J-cut or L-cut). */
  only?: boolean;
  /** A clip on the track to treat as not there (the other clip in a roll). */
  ignore?: string;
}

/**
 * The range a clip's edge can be dragged to (timeline frames), for the clip and its linked
 * partner together (or the clip alone, with `only`): not past the media's first or last frame,
 * not over a neighbour on the track, and always at least one frame long.
 */
export function trimRange(p: Project, id: string, edge: Edge, options: TrimOptions = {}): { min: number; max: number } | undefined {
  const found = findClip(p, id);
  if (!found) return undefined;
  // Nothing on a locked track is trimmed (with its partner, the partner can't be locked either).
  if (options.only ? found.track.lock : lockedGroup(p, id)) return undefined;
  const clip = found.clip;
  let min = -Infinity;
  let max = Infinity;
  for (const cid of options.only ? [id] : withLinked(p, [id])) {
    const { track, clip: c } = findClip(p, cid)!;
    const m = mediaOf(p, c);
    const still = isStill(p, c);
    // A video at another speed has its file's frames spread over more or fewer timeline frames.
    const total = m && !still ? Math.floor(mediaFrames(p, m) / speedOf(c) + 1e-6) : m ? mediaFrames(p, m) : still ? Math.round(STILL_MAX_SECONDS * fps(p)) : c.out;
    const offset = (edge === 'start' ? c.at : clipEnd(c)) - (edge === 'start' ? clip.at : clipEnd(clip));
    const room = edgeRoom(track, c, edge, options.ignore);
    if (edge === 'start') {
      // A picture's start can be stretched back as far as there's room; a video only to its first frame.
      const earliest = still ? Math.max(room.lo, clipEnd(c) - total) : Math.max(room.lo, c.at - c.in);
      min = Math.max(min, earliest - offset);
      max = Math.min(max, room.hi - offset);
    } else {
      const latest = still ? Math.min(room.hi, c.at + total) : Math.min(room.hi, c.at + (total - c.in));
      min = Math.max(min, room.lo - offset);
      max = Math.min(max, latest - offset);
    }
  }
  // Trimmed alone, a linked clip still shares at least one frame of time with its partner.
  const partner = options.only && clip.linkedTo ? findClip(p, clip.linkedTo)?.clip : undefined;
  if (partner) {
    if (edge === 'start') max = Math.min(max, clipEnd(partner) - 1);
    else min = Math.max(min, partner.at + 1);
  }
  return { min, max };
}

/**
 * Where one edge of a clip can go on its track, leaving out media limits (timeline frames,
 * `lo` to `hi`): never over a neighbour it doesn't already overlap, and, inside a crossfade, never
 * so far that one clip would be inside the other or three would overlap. Always a frame long.
 */
function edgeRoom(track: Track, c: Clip, edge: Edge, ignore?: string): { lo: number; hi: number } {
  const others = sorted(track.clips.filter((o) => o.id !== c.id && o.id !== ignore));
  const before = others.filter((o) => o.at < c.at);
  const prev = before.at(-1);
  const prev2 = before.at(-2);
  const after = others.filter((o) => o.at > c.at);
  const next = after[0];
  const next2 = after[1];
  const intoPrev = !!prev && clipEnd(prev) > c.at;
  const intoNext = !!next && next.at < clipEnd(c);
  if (edge === 'start') {
    const lo = intoPrev ? Math.max(prev!.at + 1, prev2 ? clipEnd(prev2) : 0) : prev ? clipEnd(prev) : 0;
    const hi = Math.min(clipEnd(c) - 1, intoNext ? next!.at - 1 : Infinity);
    return { lo, hi };
  }
  const lo = Math.max(c.at + 1, intoPrev ? clipEnd(prev!) + 1 : -Infinity);
  const hi = intoNext ? Math.min(clipEnd(next!) - 1, next2 ? next2.at : Infinity) : next ? next.at : Infinity;
  return { lo, hi };
}

/** Moves one edge of a clip (and its linked partner, unless `only`) to a timeline frame, within trimRange. */
export function trimClip(p: Project, id: string, edge: Edge, frame: number, options: TrimOptions = {}): Project {
  const found = findClip(p, id);
  const range = trimRange(p, id, edge, options);
  if (!found || !range) return p;
  const target = Math.min(range.max, Math.max(range.min, Math.round(frame)));
  const delta = target - (edge === 'start' ? found.clip.at : clipEnd(found.clip));
  if (delta === 0) return p;
  const ids = options.only ? new Set([id]) : withLinked(p, [id]);
  return mapClips(p, (c) => (ids.has(c.id) ? moveEdge(p, c, edge, delta) : c));
}

function moveEdge(p: Project, c: Clip, edge: Edge, delta: number): Clip {
  // Envelope points keep their places on the timeline, cut to the clip's new length.
  if (edge === 'end') return withRefit(fitFades({ ...c, out: c.out + delta }), 0, clipLength(c) + delta);
  const still = isStill(p, c);
  // A picture (or a title) has no "first frame": stretching its start just makes it longer.
  return withRefit(fitFades(still ? { ...c, at: c.at + delta, out: c.out - delta } : { ...c, at: c.at + delta, in: c.in + delta }), delta, clipLength(c) - delta);
}

// ---- rolling the cut between two clips ----

/** The clip on the same track whose edge touches this edge of a clip, if any. */
export function touchingClip(p: Project, id: string, edge: Edge): Clip | undefined {
  const found = findClip(p, id);
  if (!found) return undefined;
  const c = found.clip;
  return found.track.clips.find((o) => o.id !== c.id && (edge === 'end' ? o.at === clipEnd(c) : clipEnd(o) === c.at));
}

/**
 * Where the cut between a clip and the clip touching that edge can be rolled to: one gets longer
 * and the other shorter, each alone (not their linked partners). Undefined if nothing touches.
 */
export function rollRange(p: Project, id: string, edge: Edge): { min: number; max: number; other: string } | undefined {
  const other = touchingClip(p, id, edge);
  if (!other) return undefined;
  const mine = trimRange(p, id, edge, { only: true, ignore: other.id });
  const theirs = trimRange(p, other.id, edge === 'end' ? 'start' : 'end', { only: true, ignore: id });
  if (!mine || !theirs) return undefined;
  return { min: Math.max(mine.min, theirs.min), max: Math.min(mine.max, theirs.max), other: other.id };
}

/** Rolls the cut at this edge of a clip to a timeline frame (see rollRange). */
export function rollEdit(p: Project, id: string, edge: Edge, frame: number): Project {
  const found = findClip(p, id);
  const range = rollRange(p, id, edge);
  if (!found || !range || range.min > range.max) return p;
  const target = Math.min(range.max, Math.max(range.min, Math.round(frame)));
  const delta = target - (edge === 'start' ? found.clip.at : clipEnd(found.clip));
  if (delta === 0) return p;
  const otherEdge: Edge = edge === 'end' ? 'start' : 'end';
  return mapClips(p, (c) => (c.id === id ? moveEdge(p, c, edge, delta) : c.id === range.other ? moveEdge(p, c, otherEdge, delta) : c));
}

/** How far a linked clip's edge is from its partner's, in frames (+: the partner's edge is later). */
export function edgeOffset(p: Project, c: Clip, edge: Edge): number {
  const o = c.linkedTo ? findClip(p, c.linkedTo)?.clip : undefined;
  if (!o) return 0;
  return edge === 'start' ? o.at - c.at : clipEnd(o) - clipEnd(c);
}

// ---- splitting ----

/**
 * Splits clips at a timeline frame: the chosen clips (and partners), or every clip under the
 * frame when none are chosen. A clip is only split where the frame is inside it.
 */
export function splitClips(p: Project, ids: Iterable<string> | null, frame: number): { project: Project; newIds: string[] } {
  const chosen = ids ? withLinked(p, ids) : null;
  const locked = new Set(p.tracks.filter((t) => t.lock).flatMap((t) => t.clips.map((c) => c.id)));
  // Nothing is split inside a crossfade (it would leave one piece inside the other clip), nor is its partner.
  const inCross = withLinked(
    p,
    p.tracks.flatMap((t) => {
      const here = clipsOn(t, frame);
      return here.length > 1 ? here.map((c) => c.id) : [];
    }),
  );
  const targets = allClips(p).filter((c) => (!chosen || chosen.has(c.id)) && !locked.has(c.id) && !inCross.has(c.id) && c.at < frame && frame < clipEnd(c));
  if (targets.length === 0) return { project: p, newIds: [] };
  const newId = idMaker(p);
  const second = new Map(targets.map((c) => [c.id, newId()]));
  const added: { trackId: string; clip: Clip }[] = [];
  const next = mapClips(p, (c, track) => {
    const right = second.get(c.id);
    if (!right) return c;
    const cut = c.in + (frame - c.at);
    // Each piece gets its part of the envelopes, keeping the line's shape at the cut.
    const [leftEnv, rightEnv] = splitEnvelopes(c.envelopes, frame - c.at, clipLength(c));
    // The second piece starts at the cut, so it takes over from nothing: no transition.
    const { fadeIn, fadeOut, linkedTo: _, envelopes: ____, transition: ______, ...shared } = c;
    // The pieces stay linked where both clips are split. Where only this one is (the frame is
    // where its partner has run out, at a J-cut or L-cut), the piece over its partner keeps it.
    const linked = c.linkedTo ? findClip(p, c.linkedTo)?.clip : undefined;
    const partnerSplit = linked ? second.get(linked.id) : undefined;
    const rightKeeps = !!linked && !partnerSplit && linked.at >= frame;
    const rightLink = partnerSplit ?? (rightKeeps ? linked!.id : undefined);
    added.push({ trackId: track.id, clip: fitFades({ ...shared, id: right, in: cut, out: c.out, at: frame, ...(rightLink ? { linkedTo: rightLink } : {}), ...(fadeOut ? { fadeOut } : {}), ...(rightEnv ? { envelopes: rightEnv } : {}) }) });
    const { fadeOut: __, linkedTo: ___, envelopes: _____, ...left } = c;
    const leftLink = linked && !rightKeeps ? linked.id : undefined;
    return fitFades({ ...left, out: cut, ...(leftLink ? { linkedTo: leftLink } : {}), ...(fadeIn ? { fadeIn } : {}), ...(leftEnv ? { envelopes: leftEnv } : {}) });
  });
  // A partner that wasn't split now points at the piece that kept it.
  for (const c of targets) {
    const linked = c.linkedTo ? findClip(p, c.linkedTo)?.clip : undefined;
    if (linked && !second.has(linked.id) && linked.at >= frame) {
      const right = second.get(c.id)!;
      for (const t of next.tracks) t.clips = t.clips.map((x) => (x.id === linked.id ? { ...x, linkedTo: right } : x));
    }
  }
  return {
    project: { ...next, tracks: next.tracks.map((t) => ({ ...t, clips: sorted([...t.clips, ...added.filter((a) => a.trackId === t.id).map((a) => a.clip)]) })) },
    newIds: [...second.values()],
  };
}

// ---- deleting ----

/** Removes clips (and partners), leaving a gap. Clips on locked tracks stay. */
export function deleteClips(p: Project, ids: Iterable<string>): Project {
  const gone = editable(p, ids);
  if (gone.size === 0) return p;
  return mapClips(p, (c) => (gone.has(c.id) ? null : c));
}

/**
 * Removes clips (and partners) and closes the gaps they leave, moving later clips on every track
 * back by the same amount, as far as the other tracks have room. Linked clips stay in sync.
 */
export function rippleDelete(p: Project, ids: Iterable<string>): Project {
  const gone = editable(p, ids);
  const removed = allClips(p).filter((c) => gone.has(c.id));
  if (removed.length === 0) return p;
  // The spans removed, merged and taken from the right so earlier shifts don't disturb later ones.
  const spans = removed.map((c) => [c.at, clipEnd(c)] as [number, number]).sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else merged.push([...s]);
  }
  let next = deleteClips(p, gone);
  for (const [s, e] of merged.reverse()) {
    // Close up to the last thing still ending before the gap's end, on any track.
    const close = allClips(next)
      .filter((c) => c.at < e)
      .reduce((x, c) => Math.max(x, clipEnd(c)), s);
    if (close >= e) continue;
    const back = e - close;
    next = mapClips(next, (c) => (c.at >= e ? { ...c, at: c.at - back } : c));
  }
  // Closing a gap next to a crossfade could slide a clip into one: then the gap stays.
  return overlapsOk(next) ? next : deleteClips(p, gone);
}

// ---- linking ----

/** Whether any of these clips is linked. */
export function anyLinked(p: Project, ids: Iterable<string>): boolean {
  for (const id of ids) if (findClip(p, id)?.clip.linkedTo) return true;
  return false;
}

/** Unlinks the clips from their partners, so each can be moved and trimmed on its own. */
export function unlinkClips(p: Project, ids: Iterable<string>): Project {
  const set = editable(p, ids);
  if (![...set].some((id) => findClip(p, id)?.clip.linkedTo)) return p;
  return mapClips(p, (c) => {
    if (!set.has(c.id) || !c.linkedTo) return c;
    const { linkedTo: _, ...rest } = c;
    return rest;
  });
}

/** Whether two clips of the same file play the same moment at the same time on the timeline. */
export function inSync(a: Clip, b: Clip): boolean {
  return a.media === b.media && a.at - a.in === b.at - b.in && speedOf(a) === speedOf(b);
}

/**
 * Links one video clip and one audio clip from the same file, if neither is linked yet and they're
 * in sync. Null, with the reason, otherwise.
 */
export function canLink(p: Project, ids: Iterable<string>): [Clip, Clip] | null {
  const list = [...new Set(ids)].map((id) => findClip(p, id)).filter((x) => !!x);
  if (list.length !== 2) return null;
  const v = list.find((x) => x.track.kind === 'video');
  const a = list.find((x) => x.track.kind === 'audio');
  if (!v || !a || v.track.lock || a.track.lock || v.clip.linkedTo || a.clip.linkedTo || !inSync(v.clip, a.clip)) return null;
  return [v.clip, a.clip];
}

/** Links a picture and its sound. Each keeps its own fades. */
export function linkClips(p: Project, ids: Iterable<string>): Project {
  const pair = canLink(p, ids);
  if (!pair) return p;
  const [v, a] = pair;
  return mapClips(p, (c) => (c.id === v.id ? { ...c, linkedTo: a.id } : c.id === a.id ? { ...c, linkedTo: v.id } : c));
}

// ---- checks ----

/** Whether two projects have the same clips in the same places. */
export function sameTimeline(a: Project, b: Project): boolean {
  return JSON.stringify(a.tracks) === JSON.stringify(b.tracks);
}

/** Problems with a timeline (used by the tests): overlaps, and linked clips out of step. */
export function timelineProblems(p: Project): string[] {
  const problems: string[] = [];
  for (const t of p.tracks) {
    const cs = sorted(t.clips);
    const overlap = overlapProblem(cs);
    if (overlap) problems.push(`${overlap} on ${t.id}`);
    if (t.kind === 'caption' && anyOverlap(cs)) problems.push(`captions overlap on ${t.id}`);
    for (const c of cs) {
      if (c.in < 0 || c.out <= c.in || c.at < 0) problems.push(`${c.id} has impossible times`);
      if ((c.fadeIn?.frames ?? 0) + (c.fadeOut?.frames ?? 0) > clipLength(c)) problems.push(`${c.id}'s fades are longer than it`);
      const m = mediaOf(p, c);
      if (m && m.kind !== 'image' && c.out * speedOf(c) > mediaFrames(p, m) + 1e-6) problems.push(`${c.id} runs past the end of its media`);
    }
  }
  for (const c of allClips(p)) {
    if (!c.linkedTo) continue;
    const o = findClip(p, c.linkedTo)?.clip;
    if (!o) problems.push(`${c.id} is linked to a missing clip`);
    else if (o.linkedTo !== c.id) problems.push(`${c.id} and ${o.id} aren't linked both ways`);
    else if (!inSync(c, o)) problems.push(`${c.id} and ${o.id} are out of sync`);
    else if (c.at >= clipEnd(o) || o.at >= clipEnd(c)) problems.push(`${c.id} and ${o.id} don't overlap in time`);
  }
  return problems;
}

/**
 * The source time (seconds, from the media's first timestamp) shown at a timeline frame of a
 * clip: the source frame closest to it (Phase 0 plan, section 10), found by asking for the time
 * half a source frame on.
 */
export function sourceSeconds(p: Project, clip: Clip, frame: number, sourceFps: number | null): number {
  const t = ((clip.in + (frame - clip.at)) * speedOf(clip)) / fps(p);
  return sourceFps ? t + 0.5 / sourceFps - 1e-6 : t;
}
