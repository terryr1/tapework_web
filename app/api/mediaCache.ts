import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { getImageUrl } from '../constants';

/**
 * Shared cache for clip audio, so each file downloads once and every screen
 * reuses it: the feed, the artist page and the recorder often load the same
 * song back to back.
 *
 * Files are keyed by their storage path, not the signed URL: each API
 * response signs URLs differently, but the object underneath is the same.
 * They live in the app's cache folder, so they also survive app restarts
 * (iOS may clear that folder when the device runs low on space).
 */

const CLIPS_DIR = new Directory(Paths.cache, 'clips');

// In-flight and finished downloads, so two screens asking at once share one
const downloads = new Map<string, Promise<string>>();

const storageKey = (signedUrl: string) => decodeURIComponent(new URL(signedUrl).pathname);

// Every screen shares one native audio player. This remembers which song it
// holds (the joined local audio paths), so a screen coming back into view
// can tell whether another screen (e.g. the recorder) replaced its song.
let loadedSongKey: string | null = null;
export const getLoadedSongKey = () => loadedSongKey;
export const setLoadedSongKey = (key: string) => {
    loadedSongKey = key;
};

/** Local file URI for a clip's audio, downloading it only if needed. */
export const downloadClipAudio = (signedUrl: string): Promise<string> => {
    const key = storageKey(signedUrl);
    const existing = downloads.get(key);
    if (existing) return existing;

    const download = (async () => {
        if (!CLIPS_DIR.exists) {
            CLIPS_DIR.create({ intermediates: true });
        }
        // Stable name from the storage path. It keeps the original extension
        // (e.g. .m4a), which the audio engine uses to read the file.
        const file = new File(CLIPS_DIR, key.replace(/[^a-zA-Z0-9._-]/g, '_'));
        if (file.exists && (file.size ?? 0) > 0) {
            return file.uri;
        }
        const downloaded = await File.downloadFileAsync(signedUrl, file, { idempotent: true });
        return downloaded.uri;
    })();

    downloads.set(key, download);
    // A failed download shouldn't be remembered; let the next request retry
    download.catch(() => downloads.delete(key));
    return download;
};

/**
 * Clip details for the UI with art ready right away and no audio yet. Lets a
 * screen show the album art immediately instead of waiting for downloads.
 */
export const clipsWithArt = (clipData: any[]) =>
    clipData.map((clip) => ({
        ...clip,
        artUri: getImageUrl(clip.artistId),
        enabled: true,
        streamUri: '',
    }));

/** The same clips once every track's audio is downloaded (or cached). */
export const clipsWithAudio = async (clipData: any[]) =>
    Promise.all(
        clipData.map(async (clip) => ({
            ...clip,
            artUri: getImageUrl(clip.artistId),
            enabled: true,
            streamUri: await downloadClipAudio(clip.streamUrl),
        }))
    );

/**
 * Downloads a song's audio and art into the caches without showing it, so
 * picking it later starts instantly. Failures are ignored (it just won't be
 * preloaded). `response` is an API song: { clipData, compositeData }.
 */
export const preloadSong = async (response: any) => {
    const clipData: any[] = response?.clipData ?? [];
    if (clipData.length === 0) return;
    const artUrls = [...new Set(clipData.map((clip) => getImageUrl(clip.artistId)))];
    await Promise.all([
        Image.prefetch(artUrls, 'memory-disk').catch(() => false),
        ...clipData
            .filter((clip) => clip.streamUrl)
            .map((clip) => downloadClipAudio(clip.streamUrl).catch(() => null)),
    ]);
};

/**
 * Shows a song in two steps: art right away, then audio when it's ready.
 * Keeps any tracks the user muted while audio was downloading. `isCurrent`
 * guards against an older song's downloads finishing after a newer song
 * has been picked.
 */
export const loadSongInTwoSteps = async (
    clipData: any[],
    setClips: (update: (prev: any[]) => any[]) => void,
    isCurrent: () => boolean
) => {
    setClips(() => clipsWithArt(clipData));
    const ready = await clipsWithAudio(clipData);
    if (!isCurrent()) return;
    setClips((prev) =>
        ready.map((clip) => ({
            ...clip,
            enabled: prev.find((p) => p.id === clip.id)?.enabled ?? true,
        }))
    );
};
