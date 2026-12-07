import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Animated, { Easing, SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { getLoadedSongKey } from '../../api/mediaCache';
import { useGlobalAudioPlayer } from '../AudioPlayerContext';
import { freshMemory, toLevels, WAVE_TIMING } from '../tabWave';
import { ClipDetails } from './mixtape';

/**
 * An inner edge glow on each album-art tile, driven by that tile's own
 * layer: the audio engine measures every layer's loudness (RMS envelope)
 * before mixing them (getTrackLevels). Loud moments light the tile's edge,
 * silence leaves no glow, and a muted layer's tile stays dark.
 *
 * Each layer is measured against its own recent peak (in decibels), so a
 * quiet guitar still glows on its own hits instead of being drowned out by
 * a loud drum layer.
 *
 * Cost: one reading 60 times a second, only while music plays, the screen
 * is in view and the app is open. Each tile animates one opacity on the UI
 * thread; the glow itself is a few still borders.
 */

// The most tiles the art shows (mixtapeArt's 9-tile layout)
const MAX_TILES = 9;
const BAND_COUNT = 7;
// Per-layer loudness scaling (like the old tab-bar wave's, per layer)
const RANGE_DB = 30; // this far below the layer's recent peak = no glow
const PEAK_FALL_DB_PER_SEC = 6;
const MIN_PEAK_DB = -50;
const AVERAGE_SECONDS = 0.4;
const STEADY_SHARE = 0.55; // how much of the plain level shows
const BEAT_BOOST = 1.2; // how strongly a jump above average flares
// Glow: rise fast on hits, fade a little slower than the bars did
const RISE_MS = 30;
const FALL_MS = 260;
// The glow's layers, outside in: [width, opacity] at full loudness.
// Stacked, they fade from a bright 2pt line at the edge to nothing ~12pt in.
const GLOW_LAYERS: [number, number][] = [
    [12, 0.06],
    [7, 0.12],
    [4, 0.22],
    [2, 0.7],
];
const GLOW_COLOR = '255,255,255';
const RADIUS = 5;

type Memory = { peakDb: number[]; average: number[] };

/** One layer's raw envelope -> 0..1 against its own recent peak, with a beat flare */
const toLevel = (raw: number, memory: Memory, i: number, dt: number) => {
    const db = 20 * Math.log10(Math.max(raw, 1e-6));
    const peak = Math.max(db, memory.peakDb[i] - PEAK_FALL_DB_PER_SEC * dt, MIN_PEAK_DB);
    memory.peakDb[i] = peak;
    const level = Math.min(1, Math.max(0, (db - (peak - RANGE_DB)) / RANGE_DB));
    const average = memory.average[i] + (level - memory.average[i]) * (1 - Math.exp(-dt / AVERAGE_SECONDS));
    memory.average[i] = average;
    return Math.min(1, STEADY_SHARE * level + BEAT_BOOST * Math.max(0, level - average));
};

/**
 * One glow level (0..1) per tile, following its layer while music plays and
 * fading to 0 when it stops.
 */
export function useTileLevels(clips: ClipDetails[], enabled: boolean): SharedValue<number>[] {
    const player = useGlobalAudioPlayer();
    const isFocused = useIsFocused();
    // Fixed count, so hooks run in the same order every render
    const levels = Array.from({ length: MAX_TILES }, () => useSharedValue(0));

    // Which engine track each tile plays: the player loads only clips with
    // audio, in this order (see the player controls' loadSong)
    const songKey = clips.map((clip) => clip.streamUri).join(',');
    const trackOfTile = (() => {
        let track = 0;
        return clips.map((clip) => (clip.streamUri ? track++ : -1));
    })();
    const enabledKey = clips.map((c) => c.enabled).join(',');

    useEffect(() => {
        if (!enabled) return;
        const getTrackLevels = NativeAudioInterfaceModule.getTrackLevels;
        const getLevels = NativeAudioInterfaceModule.getLevels;
        if (!player.isPlaying || !isFocused || (!getTrackLevels && !getLevels)) {
            levels.forEach((v) => { v.value = withTiming(0, { duration: 250, easing: Easing.linear }); });
            return;
        }

        const { POLL_MS, LATENCY_CHECK_MS, MAX_LATENCY_MS } = WAVE_TIMING;
        const memory: Memory = {
            peakDb: new Array(MAX_TILES).fill(MIN_PEAK_DB),
            average: new Array(MAX_TILES).fill(0),
        };
        const mixMemory = freshMemory();
        const lastTarget = new Array(MAX_TILES).fill(0);
        const getOutputLatency = NativeAudioInterfaceModule.getOutputLatency;
        let latencyMs = 0;
        let latencyCheckedAt = 0;
        // Readings wait out the output latency (Bluetooth), so the glow
        // lands with what you hear
        const queue: { at: number; values: number[] }[] = [];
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
                // Another screen's song is in the player: no glow here
                const ours = getLoadedSongKey() === songKey;
                let values: number[];
                if (!ours) {
                    values = new Array(MAX_TILES).fill(0);
                } else if (getTrackLevels) {
                    const raw = getTrackLevels() ?? [];
                    values = Array.from({ length: MAX_TILES }, (_, t) => {
                        const track = trackOfTile[t] ?? -1;
                        return track >= 0 && track < raw.length ? toLevel(raw[track], memory, t, dt) : 0;
                    });
                } else {
                    // Builds without the per-layer meter: every unmuted tile
                    // glows with the whole song
                    const bands = toLevels(getLevels?.() ?? [], mixMemory, dt);
                    const mix = bands.reduce((a, b) => a + b, 0) / BAND_COUNT;
                    values = Array.from({ length: MAX_TILES }, (_, t) => (clips[t]?.enabled && (trackOfTile[t] ?? -1) >= 0 ? mix : 0));
                }
                queue.push({ at: now, values });
                let due: number[] | null = null;
                while (queue.length > 0 && now - queue[0].at >= latencyMs) due = queue.shift()!.values;
                if (!due) return;
                due.forEach((value, i) => {
                    const rising = value > lastTarget[i];
                    lastTarget[i] = value;
                    levels[i].value = withTiming(value, {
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
    }, [enabled, player.isPlaying, isFocused, songKey, enabledKey]);

    return levels;
}

/**
 * The glow around the inside edge of one tile. Fills the tile; taps pass
 * through to it (tapping a tile mutes its layer).
 */
export function TileGlow({ level }: { level: SharedValue<number> }) {
    const style = useAnimatedStyle(() => ({ opacity: level.value }));
    return (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
            {GLOW_LAYERS.map(([width, opacity]) => (
                <View
                    key={width}
                    style={[StyleSheet.absoluteFill, {
                        borderRadius: RADIUS,
                        borderWidth: width,
                        borderColor: `rgba(${GLOW_COLOR},${opacity})`,
                    }]}
                />
            ))}
        </Animated.View>
    );
}
