// The timeline's edit model (Phase 0 plan, section 10): every edit is a pure function from one
// project to the next, so each one and its undo can be tested without a screen.
//
// Times are whole frames at the project's frame rate. A clip shows its media from frame `in` up
// to (not including) frame `out`, starting at timeline frame `at`.
//
// Two rules hold after every operation:
// - Nothing overlaps on a track. Dropping or moving clips onto others never covers them: the
//   clips from the landing point on move along to make room, by the same amount on every track,
//   so nothing drifts out of step.
// - Linked clips (a video clip and its own sound) are moved, trimmed, split and deleted together,
//   so they stay in sync: the same moment of the file plays at the same moment on the timeline in
//   both (`at - in` is the same). Their edges can differ (docs/Plan_SplitEdits.md): a clip's sound
//   can start before its picture (a J-cut) or carry on after it (an L-cut), made by trimming just
//   one of them (`only`) or by rolling the cut between two clips.
// A clip's level and fades (src/shared/mix.ts) go with it: a trim keeps its fades, shortened if the
// clip gets too short for them, and a split gives the fade-in to the first half and the fade-out
// to the second. Linked clips each have their own fades.
import type { Project } from './project';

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

/** How many frames of a media file there are, at the project's frame rate. */
export function mediaFrames(p: Project, m: Media): number {
  if (m.kind === 'image' || m.duration === null) return Math.round(STILL_MAX_SECONDS * fps(p));
  return Math.max(1, Math.floor(m.duration * fps(p) + 1e-6));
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
export function clipAt(p: Project, kind: TrackKind, frame: number): Clip | undefined {
  return p.tracks.find((t) => t.kind === kind)?.clips.find((c) => c.at <= frame && frame < clipEnd(c));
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

/** "c1", "c2"… one more than the highest in use. */
function idMaker(p: Project): () => string {
  let max = 0;
  for (const c of allClips(p)) {
    const n = /^c(\d+)$/.exec(c.id);
    if (n) max = Math.max(max, Number(n[1]));
  }
  return () => `c${++max}`;
}

const sorted = (clips: Clip[]) => [...clips].sort((a, b) => a.at - b.at);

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

const ALL_TRACKS: ReadonlySet<TrackKind> = new Set(['video', 'audio']);

/**
 * Where something dropped at `frame` lands: if it's in the middle of a clip (one not being
 * moved) on a track it goes on, the nearer edge of that clip, so nothing is ever split or
 * covered by a drop.
 */
export function landingFrame(p: Project, frame: number, moving: ReadonlySet<string> = new Set(), onto: ReadonlySet<TrackKind> = ALL_TRACKS): number {
  let at = Math.max(0, Math.round(frame));
  const candidates = p.tracks.filter((t) => onto.has(t.kind)).flatMap((t) => t.clips);
  for (let i = 0; i < 50; i++) {
    const inside = candidates.find((c) => !moving.has(c.id) && c.at < at && at < clipEnd(c));
    if (!inside) return at;
    at = at - inside.at < clipEnd(inside) - at ? inside.at : clipEnd(inside);
  }
  return at;
}

/**
 * Moves the clips from `at` on along, just far enough to leave `length` frames free at `at` on
 * the tracks being dropped onto. Every track moves by the same amount, so linked clips stay in
 * sync. `at` must not be inside a clip on those tracks (use landingFrame first).
 */
function makeRoom(p: Project, at: number, length: number, moving: ReadonlySet<string>, onto: ReadonlySet<TrackKind>): Project {
  let push = 0;
  for (const t of p.tracks.filter((x) => onto.has(x.kind))) {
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
    return m ? sum + placedFrames(p, m) : sum;
  }, 0);
}

/**
 * Places media files one after another from `frame` (or the nearest clip edge). A video's own
 * sound goes on the audio track, linked to its picture. Later clips move along to make room.
 */
/** The tracks media files go on: pictures on the video track, sound on the audio track. */
export function tracksFor(p: Project, mediaIds: string[]): Set<TrackKind> {
  const out = new Set<TrackKind>();
  for (const id of mediaIds) {
    const m = p.media.find((x) => x.id === id);
    if (!m) continue;
    if (m.kind !== 'audio') out.add('video');
    if (m.kind !== 'image' && m.audio) out.add('audio');
  }
  return out;
}

export function insertMedia(p: Project, mediaIds: string[], frame: number): { project: Project; clipIds: string[]; at: number } {
  const items = mediaIds.map((id) => p.media.find((m) => m.id === id)).filter((m): m is Media => !!m);
  const onto = tracksFor(p, mediaIds);
  const at = landingFrame(p, frame, new Set(), onto);
  if (items.length === 0) return { project: p, clipIds: [], at };
  const total = items.reduce((s, m) => s + placedFrames(p, m), 0);
  let next = makeRoom(p, at, total, new Set(), onto);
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
  next = { ...next, tracks: next.tracks.map((t) => ({ ...t, clips: sorted([...t.clips, ...added.filter((x) => x.kind === t.kind).map((x) => x.clip)]) })) };
  return { project: next, clipIds: added.map((x) => x.clip.id), at };
}

// ---- moving ----

/**
 * Moves clips (and their linked partners) together by `delta` frames, keeping their spacing.
 * Where they land in the middle of another clip, they go to its nearer edge; clips from there
 * on move along to make room. Returns where the first moved clip landed.
 */
export function moveClips(p: Project, ids: Iterable<string>, delta: number): { project: Project; at: number; moved: boolean } {
  const moving = withLinked(p, ids);
  const clips = allClips(p).filter((c) => moving.has(c.id));
  if (clips.length === 0) return { project: p, at: 0, moved: false };
  const start = Math.min(...clips.map((c) => c.at));
  const end = Math.max(...clips.map(clipEnd));
  const onto = new Set(p.tracks.filter((t) => t.clips.some((c) => moving.has(c.id))).map((t) => t.kind));
  const at = landingFrame(p, Math.max(0, start + Math.round(delta)), moving, onto);
  const shift = at - start;
  let next = makeRoom(p, at, end - start, moving, onto);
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
  const clip = found.clip;
  let min = -Infinity;
  let max = Infinity;
  for (const cid of options.only ? [id] : withLinked(p, [id])) {
    const { track, clip: c } = findClip(p, cid)!;
    const m = mediaOf(p, c);
    const still = m?.kind === 'image';
    const total = m ? mediaFrames(p, m) : c.out;
    const offset = (edge === 'start' ? c.at : clipEnd(c)) - (edge === 'start' ? clip.at : clipEnd(clip));
    const others = track.clips.filter((o) => o.id !== c.id && o.id !== options.ignore);
    const before = others.filter((o) => clipEnd(o) <= c.at).reduce((x, o) => Math.max(x, clipEnd(o)), 0);
    const after = others.filter((o) => o.at >= clipEnd(c)).reduce((x, o) => Math.min(x, o.at), Infinity);
    if (edge === 'start') {
      // A picture's start can be stretched back as far as there's room; a video only to its first frame.
      const earliest = still ? Math.max(before, clipEnd(c) - total) : Math.max(before, c.at - c.in);
      min = Math.max(min, earliest - offset);
      max = Math.min(max, clipEnd(c) - 1 - offset);
    } else {
      const latest = still ? Math.min(after, c.at + total) : Math.min(after, c.at + (total - c.in));
      min = Math.max(min, c.at + 1 - offset);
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
  if (edge === 'end') return fitFades({ ...c, out: c.out + delta });
  const still = mediaOf(p, c)?.kind === 'image';
  // A picture has no "first frame": stretching its start just makes it longer.
  return fitFades(still ? { ...c, at: c.at + delta, out: c.out - delta } : { ...c, at: c.at + delta, in: c.in + delta });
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
  const targets = allClips(p).filter((c) => (!chosen || chosen.has(c.id)) && c.at < frame && frame < clipEnd(c));
  if (targets.length === 0) return { project: p, newIds: [] };
  const newId = idMaker(p);
  const second = new Map(targets.map((c) => [c.id, newId()]));
  const added: { trackId: string; clip: Clip }[] = [];
  const next = mapClips(p, (c, track) => {
    const right = second.get(c.id);
    if (!right) return c;
    const cut = c.in + (frame - c.at);
    const { fadeIn, fadeOut, linkedTo: _, ...shared } = c;
    // The pieces stay linked where both clips are split. Where only this one is (the frame is
    // where its partner has run out, at a J-cut or L-cut), the piece over its partner keeps it.
    const linked = c.linkedTo ? findClip(p, c.linkedTo)?.clip : undefined;
    const partnerSplit = linked ? second.get(linked.id) : undefined;
    const rightKeeps = !!linked && !partnerSplit && linked.at >= frame;
    const rightLink = partnerSplit ?? (rightKeeps ? linked!.id : undefined);
    added.push({ trackId: track.id, clip: fitFades({ ...shared, id: right, in: cut, out: c.out, at: frame, ...(rightLink ? { linkedTo: rightLink } : {}), ...(fadeOut ? { fadeOut } : {}) }) });
    const { fadeOut: __, linkedTo: ___, ...left } = c;
    const leftLink = linked && !rightKeeps ? linked.id : undefined;
    return fitFades({ ...left, out: cut, ...(leftLink ? { linkedTo: leftLink } : {}), ...(fadeIn ? { fadeIn } : {}) });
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

/** Removes clips (and partners), leaving a gap. */
export function deleteClips(p: Project, ids: Iterable<string>): Project {
  const gone = withLinked(p, ids);
  if (gone.size === 0) return p;
  return mapClips(p, (c) => (gone.has(c.id) ? null : c));
}

/**
 * Removes clips (and partners) and closes the gaps they leave, moving later clips on every track
 * back by the same amount, as far as the other tracks have room. Linked clips stay in sync.
 */
export function rippleDelete(p: Project, ids: Iterable<string>): Project {
  const gone = withLinked(p, ids);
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
  return next;
}

// ---- linking ----

/** Whether any of these clips is linked. */
export function anyLinked(p: Project, ids: Iterable<string>): boolean {
  for (const id of ids) if (findClip(p, id)?.clip.linkedTo) return true;
  return false;
}

/** Unlinks the clips from their partners, so each can be moved and trimmed on its own. */
export function unlinkClips(p: Project, ids: Iterable<string>): Project {
  const set = withLinked(p, ids);
  return mapClips(p, (c) => {
    if (!set.has(c.id) || !c.linkedTo) return c;
    const { linkedTo: _, ...rest } = c;
    return rest;
  });
}

/** Whether two clips of the same file play the same moment at the same time on the timeline. */
export function inSync(a: Clip, b: Clip): boolean {
  return a.media === b.media && a.at - a.in === b.at - b.in;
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
  if (!v || !a || v.clip.linkedTo || a.clip.linkedTo || !inSync(v.clip, a.clip)) return null;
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
    for (let i = 1; i < cs.length; i++) if (cs[i].at < clipEnd(cs[i - 1])) problems.push(`${cs[i - 1].id} and ${cs[i].id} overlap on ${t.id}`);
    for (const c of cs) {
      if (c.in < 0 || c.out <= c.in || c.at < 0) problems.push(`${c.id} has impossible times`);
      if ((c.fadeIn?.frames ?? 0) + (c.fadeOut?.frames ?? 0) > clipLength(c)) problems.push(`${c.id}'s fades are longer than it`);
      const m = mediaOf(p, c);
      if (m && m.kind !== 'image' && c.out > mediaFrames(p, m)) problems.push(`${c.id} runs past the end of its media`);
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
  const t = (clip.in + (frame - clip.at)) / fps(p);
  return sourceFps ? t + 0.5 / sourceFps - 1e-6 : t;
}
