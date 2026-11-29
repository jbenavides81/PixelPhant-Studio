// Tracks (docs/Plan_Phase2.md, section 2.1): up to 10 picture tracks and 10 sound tracks, each
// with a name, lock, show or hide (pictures) and pan (sound), and up to 4 caption tracks (stop 3d,
// docs/Plan_Phase3.md section 3.1), each with a name, a language, lock, show or hide and a style. Pure functions, like the rest of the
// edit model, so each one and its undo can be tested without a screen.
//
// Tracks of each kind are numbered by their order in the project: picture track 1 is the bottom
// layer, and higher numbers are drawn over it. A video's sound goes on the sound track with the
// same number as its picture.
import { MAX_CAPTION_TRACKS, MAX_TRACKS, type Project } from './project';

export type Track = Project['tracks'][number];
export type TrackKind = Track['kind'];

/** A track's name is at most this long. */
export const TRACK_NAME_MAX = 40;

/** The most tracks of a kind there can be: 10 picture or sound tracks, 4 caption tracks. */
export const maxTracks = (kind: TrackKind) => (kind === 'caption' ? MAX_CAPTION_TRACKS : MAX_TRACKS);

/** The fewest tracks of a kind there can be: one picture and one sound track; no caption tracks. */
export const minTracks = (kind: TrackKind) => (kind === 'caption' ? 0 : 1);

/** "video", "sound" or "caption", for messages. */
export const kindWord = (kind: TrackKind) => (kind === 'video' ? 'video' : kind === 'audio' ? 'sound' : 'caption');

/** The tracks of one kind, in order: number 1 first. */
export function tracksOf(p: Project, kind: TrackKind): Track[] {
  return p.tracks.filter((t) => t.kind === kind);
}

/** A track's number among its kind, from 1. */
export function trackNumber(p: Project, track: Track): number {
  return tracksOf(p, track.kind).findIndex((t) => t.id === track.id) + 1;
}

/** The track with this number, if there is one. */
export function trackAt(p: Project, kind: TrackKind, number: number): Track | undefined {
  return tracksOf(p, kind)[number - 1];
}

export function trackById(p: Project, id: string): Track | undefined {
  return p.tracks.find((t) => t.id === id);
}

/** "Video 2", "Sound 1", or the name it was given. */
export function trackName(p: Project, track: Track): string {
  return track.name ?? defaultTrackName(track.kind, trackNumber(p, track));
}

export function defaultTrackName(kind: TrackKind, number: number): string {
  return `${kind === 'video' ? 'Video' : kind === 'audio' ? 'Sound' : 'Captions'} ${number}`;
}

/** The track a clip is on. */
export function trackOfClip(p: Project, clipId: string): Track | undefined {
  return p.tracks.find((t) => t.clips.some((c) => c.id === clipId));
}

/** Whether a clip is on a locked track. */
export function isLocked(p: Project, clipId: string): boolean {
  return !!trackOfClip(p, clipId)?.lock;
}

/** "v3", "a2", "cc1": one more than the highest in use for that kind. */
function newTrackId(p: Project, kind: TrackKind): string {
  const prefix = kind === 'video' ? 'v' : kind === 'audio' ? 'a' : 'cc';
  let max = 0;
  for (const t of p.tracks) {
    const n = new RegExp(`^${prefix}(\\d+)$`).exec(t.id);
    if (n) max = Math.max(max, Number(n[1]));
  }
  let id = `${prefix}${max + 1}`;
  while (p.tracks.some((t) => t.id === id)) id = `${id}x`;
  return id;
}

/** Puts a track after the last track of its kind (or, for pictures, before the first sound track; captions go last). */
function withTrackAdded(p: Project, track: Track): Project {
  const tracks = [...p.tracks];
  let last = -1;
  tracks.forEach((t, i) => {
    if (t.kind === track.kind) last = i;
  });
  const firstSound = tracks.findIndex((t) => t.kind !== 'video');
  const firstCaption = tracks.findIndex((t) => t.kind === 'caption');
  const at = last >= 0 ? last + 1 : track.kind === 'video' && firstSound >= 0 ? firstSound : track.kind === 'audio' && firstCaption >= 0 ? firstCaption : tracks.length;
  tracks.splice(at, 0, track);
  return { ...p, tracks };
}

/** Adds a new empty track of a kind, with the next number. Null when there are already as many as there can be. */
export function addTrack(p: Project, kind: TrackKind): { project: Project; id: string } | null {
  if (tracksOf(p, kind).length >= maxTracks(kind)) return null;
  const id = newTrackId(p, kind);
  return { project: withTrackAdded(p, { id, kind, clips: [] }), id };
}

/**
 * The track with this number, adding empty tracks up to it if needed. Null when the number is
 * past the most there can be.
 */
export function ensureTrack(p: Project, kind: TrackKind, number: number): { project: Project; track: Track } | null {
  if (number < 1 || number > maxTracks(kind)) return null;
  let next = p;
  while (tracksOf(next, kind).length < number) next = addTrack(next, kind)!.project;
  return { project: next, track: trackAt(next, kind, number)! };
}

/**
 * Removes a track and its clips. A removed clip's partner on another track stays, unlinked. The
 * last picture or sound track can't be removed: the same project comes back.
 */
export function removeTrack(p: Project, id: string): Project {
  const track = trackById(p, id);
  if (!track || tracksOf(p, track.kind).length <= minTracks(track.kind)) return p;
  const gone = new Set(track.clips.map((c) => c.id));
  return {
    ...p,
    tracks: p.tracks
      .filter((t) => t.id !== id)
      .map((t) =>
        t.clips.some((c) => c.linkedTo && gone.has(c.linkedTo))
          ? {
              ...t,
              clips: t.clips.map((c) => {
                if (!c.linkedTo || !gone.has(c.linkedTo)) return c;
                const { linkedTo: _, ...rest } = c;
                return rest;
              }),
            }
          : t,
      ),
  };
}

/** Gives a track a name; an empty name goes back to "Video 2" and so on. */
export function renameTrack(p: Project, id: string, name: string): Project {
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, TRACK_NAME_MAX);
  return changeTrack(p, id, (t) => {
    const { name: old, ...rest } = t;
    if ((old ?? '') === clean) return t;
    return clean ? { ...rest, name: clean } : rest;
  });
}

/** Moves a track up (+1: a higher number) or down among its kind. The same project if it can't move. */
export function moveTrack(p: Project, id: string, by: number): Project {
  const track = trackById(p, id);
  if (!track) return p;
  const same = tracksOf(p, track.kind);
  const from = same.findIndex((t) => t.id === id);
  const to = Math.min(same.length - 1, Math.max(0, from + Math.round(by)));
  if (to === from) return p;
  const order = [...same];
  order.splice(from, 1);
  order.splice(to, 0, track);
  // The tracks of this kind keep their places in the list, in the new order.
  let i = 0;
  return { ...p, tracks: p.tracks.map((t) => (t.kind === track.kind ? order[i++] : t)) };
}

/** Locks or unlocks a track, or shows or hides a picture track. Default values are left out of the file. */
export function setTrackOptions(p: Project, id: string, change: { lock?: boolean; hidden?: boolean }): Project {
  return changeTrack(p, id, (t) => {
    const next: Track = { ...t };
    if (change.lock !== undefined) next.lock = change.lock;
    if (change.hidden !== undefined && t.kind !== 'audio') next.hidden = change.hidden;
    if (!next.lock) delete next.lock;
    if (!next.hidden) delete next.hidden;
    return next.lock === t.lock && next.hidden === t.hidden ? t : next;
  });
}

export function changeTrack(p: Project, id: string, f: (t: Track) => Track): Project {
  let changed = false;
  const tracks = p.tracks.map((t) => {
    if (t.id !== id) return t;
    const next = f(t);
    if (next !== t) changed = true;
    return next;
  });
  return changed ? { ...p, tracks } : p;
}
