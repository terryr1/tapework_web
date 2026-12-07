import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import { AppState, Dimensions } from 'react-native';
import { Easing, SharedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { getLoadedSongKey } from '../../api/mediaCache';
import { useGlobalAudioPlayer } from '../AudioPlayerContext';
import { freshMemory, toHeights, WAVE_MAX_HEIGHT, WAVE_TIMING, WaveOutline } from '../tabWave';
import { ClipDetails } from './mixtape';

/**
 * The bottom bar's wave, on each album-art tile: the same outline, crests,
 * timing and faint white fill (tabWave.tsx), pushing out of the tile's top
 * and bottom edges.
 *
 * The crests follow the song's bass, mid and treble, as the bar's did. Each
 * tile's wave is scaled by how loud its own layer is right now compared
 * with the loudest layer (the engine meters every layer before mixing,
 * getTrackLevels), so a quiet layer's wave stays small and a muted one flat.
 * With one layer, it's exactly the bar's wave.
 *
 * Cost: one reading 60 times a second, only while music plays, the screen
 * is in view and the app is open; drawing runs on the UI thread.
 */

// The most tiles the art shows (mixtapeArt's 9-tile layout)
const MAX_TILES = 9;
const BAND_COUNT = 7;
// The bar's fill was white at 7%, but on the bar the whole panel showed.
// Here only the crests outside the art show, over the blurred art behind
// the player, so 7% was nearly invisible: a stronger white.
export const TILE_WAVE_COLOR = 'rgba(255,255,255,0.3)';
// The bar's flat top edge on this phone (85% of the screen, 20pt corners),
// so a tile that size gets the wave at exactly the bar's size
const BAR_STRAIGHT_EDGE = Dimensions.get('window').width * 0.85 - 2 * 20;
// Layer loudness: how quickly a layer's share follows changes
const SHARE_SECONDS = 0.08;
// A layer this far below the loudest one has a flat wave
const SHARE_RANGE_DB = 30;

/**
 * Seven crest heights per tile (in points at scale 1), following the music
 * while it plays and easing flat when it stops.
 */
export function useTileBands(clips: ClipDetails[], enabled: boolean): SharedValue<number>[][] {
    const player = useGlobalAudioPlayer();
    const isFocused = useIsFocused();
    // Fixed count, so hooks run in the same order every render
    const values = Array.from({ length: MAX_TILES * BAND_COUNT }, () => useSharedValue(0));
    const tiles = Array.from({ length: MAX_TILES }, (_, t) => values.slice(t * BAND_COUNT, (t + 1) * BAND_COUNT));

    // Which engine track each tile plays: the player loads only clips with
    // audio, in this order (see the player controls' loadSong)
    const songKey = clips.map((clip) => clip.streamUri).join(',');
    const trackOfTile = (() => {
        let track = 0;
        return clips.map((clip) => (clip.streamUri ? track++ : -1));
    })();

    useEffect(() => {
        if (!enabled) return;
        const getLevels = NativeAudioInterfaceModule.getLevels;
        const getTrackLevels = NativeAudioInterfaceModule.getTrackLevels;
        if (!player.isPlaying || !isFocused || !getLevels) {
            values.forEach((v) => { v.value = withTiming(0, { duration: 250, easing: Easing.linear }); });
            return;
        }

        const { POLL_MS, RISE_MS, FALL_MS, LATENCY_CHECK_MS, MAX_LATENCY_MS } = WAVE_TIMING;
        const memory = freshMemory();
        const share = new Array(MAX_TILES).fill(0);
        const lastTarget = new Array(MAX_TILES * BAND_COUNT).fill(0);
        const getOutputLatency = NativeAudioInterfaceModule.getOutputLatency;
        let latencyMs = 0;
        let latencyCheckedAt = 0;
        // Readings wait out the output latency (Bluetooth), so the waves
        // move with what you hear
        const queue: { at: number; heights: number[] }[] = [];
        let lastRead = Date.now();
        let timer: ReturnType<typeof setInterval> | null = null;

        const tick = () => {
            try {
                const now = Date.now();
                const dt = Math.min((now - lastRead) / 1000, 0.25);
                lastRead = now;
                if (getOutputLatency && now - latencyCheckedAt > LATENCY_CHECK_MS) {
                    latencyCheckedAt = now;
                    latencyMs = Math.min(Math.max((getOutputLatency() ?? 0) * 1000, 0), MAX_LATENCY_MS);
                }
                // Another screen's song is in the player: stay flat
                const ours = getLoadedSongKey() === songKey;
                const crests = ours ? toHeights(getLevels() ?? [], memory, dt) : new Array(BAND_COUNT).fill(0);
                // Each layer's loudness against the loudest one. Builds
                // without the per-layer meter treat every unmuted layer as full.
                const raw = ours && getTrackLevels ? (getTrackLevels() ?? []) : null;
                const loudest = raw ? Math.max(...raw, 1e-6) : 1;
                const k = 1 - Math.exp(-dt / SHARE_SECONDS);
                const heights: number[] = [];
                for (let t = 0; t < MAX_TILES; t++) {
                    const track = trackOfTile[t] ?? -1;
                    let target = 0;
                    if (track >= 0) {
                        if (raw) {
                            // In decibels below the loudest layer: 0 dB = full
                            // wave, SHARE_RANGE_DB or more below = flat. (A plain
                            // ratio halved the wave of a layer only 6 dB quieter.)
                            const level = track < raw.length ? raw[track] : 0;
                            const below = 20 * Math.log10(Math.max(level, 1e-6) / loudest);
                            target = Math.min(1, Math.max(0, 1 + below / SHARE_RANGE_DB));
                        } else {
                            target = clips[t]?.enabled ? 1 : 0;
                        }
                        else target = clips[t]?.enabled ? 1 : 0;
                    }
                    share[t] += (target - share[t]) * k;
                    for (let b = 0; b < BAND_COUNT; b++) heights.push(crests[b] * share[t]);
                }
                queue.push({ at: now, heights });
                let due: number[] | null = null;
                while (queue.length > 0 && now - queue[0].at >= latencyMs) due = queue.shift()!.heights;
                if (!due) return;
                due.forEach((height, i) => {
                    // Rise quickly, fall slowly, like the bar
                    const rising = height > lastTarget[i];
                    lastTarget[i] = height;
                    values[i].value = withTiming(height, {
                        duration: rising ? RISE_MS : FALL_MS,
                        easing: rising ? Easing.out(Easing.quad) : Easing.linear,
                    });
                });
            } catch {
                // A missed read just skips a frame
            }
        };
        const start = () => {
            if (timer) return;
            lastRead = Date.now();
            timer = setInterval(tick, POLL_MS);
        };
        const stop = () => {
            if (timer) clearInterval(timer);
            timer = null;
        };

        // Music keeps playing in the background: don't draw what nobody sees
        if (AppState.currentState === 'active') start();
        const sub = AppState.addEventListener('change', (state) => (state === 'active' ? start() : stop()));
        return () => {
            stop();
            sub.remove();
        };
    }, [enabled, player.isPlaying, isFocused, songKey, clips.map((c) => c.enabled).join(',')]);

    return tiles;
}

/**
 * The bar's wave around one tile. Drawn behind the tile's image, so only
 * the crests pushing out of its top and bottom edges show.
 */
export function TileWave({ left, top, width, height, radius, bands }: {
    left: number;
    top: number;
    width: number;
    height: number;
    radius: number;
    bands: SharedValue<number>[];
}) {
    // Crests shortened to fit a narrower tile (the bar's full set of crests
    // spans the bar's edge), but always the bar's full height: shrinking the
    // height too left crests ~4pt tall that couldn't be seen
    const scale = Math.max(0.3, (width - 2 * radius) / BAR_STRAIGHT_EDGE);
    const margin = WAVE_MAX_HEIGHT + 2;
    return (
        <WaveOutline
            width={width}
            height={height}
            radius={radius}
            margin={margin}
            color={TILE_WAVE_COLOR}
            bands={bands}
            scale={scale}
            // WaveOutline draws at (-margin, -margin) inside its parent
            position={{ left, top }}
        />
    );
}
