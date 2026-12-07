import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Animated, { Easing, SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { getLoadedSongKey } from '../../api/mediaCache';
import { useGlobalAudioPlayer } from '../AudioPlayerContext';
import { freshMemory, toHeights, WAVE_MAX_HEIGHT, WAVE_TIMING } from '../tabWave';
import { ClipDetails } from './mixtape';

/**
 * Spotify-style bouncing bars on each album-art tile (TileBars).
 *
 * The three bars follow the song's bass, mid and treble, with the same
 * timing as the old tab-bar wave (tabWave.tsx). Each tile's bars are scaled
 * by how loud its own layer is right now compared with the loudest layer
 * (the engine meters every layer before mixing, getTrackLevels), so a quiet
 * layer's bars stay low and a muted one's rest at the bottom.
 *
 * Cost: one reading 60 times a second, only while music plays, the screen
 * is in view and the app is open; drawing runs on the UI thread.
 */

// The most tiles the art shows (mixtapeArt's 9-tile layout)
const MAX_TILES = 9;
const BAND_COUNT = 7;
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
 * Spotify-style "now playing" bars in a tile's corner: three small white
 * bars bouncing with the music (bass, mid, treble), sized by this tile's
 * own layer, so a muted or quiet layer's bars sit low.
 */
export function TileBars({ tileHeight, bands }: { tileHeight: number; bands: SharedValue<number>[] }) {
    // Scaled to the tile: ~16pt on the feed's art, smaller on small art
    const maxHeight = Math.min(16, Math.max(8, tileHeight * 0.1));
    const minHeight = Math.max(2, maxHeight * 0.2);
    const barWidth = Math.max(2, Math.round(maxHeight * 0.22));
    const inset = Math.max(4, Math.round(maxHeight * 0.5));
    return (
        <View
            pointerEvents="none"
            style={[styles.bars, { left: inset, bottom: inset, height: maxHeight, gap: barWidth * 0.7 }]}
        >
            {[2, 3, 4].map((band) => (
                <Bar key={band} value={bands[band]} width={barWidth} min={minHeight} max={maxHeight} />
            ))}
        </View>
    );
}

function Bar({ value, width, min, max }: { value: SharedValue<number>; width: number; min: number; max: number }) {
    const style = useAnimatedStyle(() => ({
        // value is a crest height, 0..WAVE_MAX_HEIGHT
        height: min + (max - min) * Math.min(1, value.value / WAVE_MAX_HEIGHT),
    }));
    return <Animated.View style={[styles.bar, { width, borderRadius: width / 2 }, style]} />;
}

const styles = StyleSheet.create({
    bars: {
        position: 'absolute',
        flexDirection: 'row',
        alignItems: 'flex-end',
        // Readable on light art too
        shadowColor: '#000',
        shadowOpacity: 0.5,
        shadowRadius: 3,
        shadowOffset: { width: 0, height: 0 },
    },
    bar: {
        backgroundColor: '#fff',
    },
});
