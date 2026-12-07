import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import { AppState, View } from 'react-native';
import Animated, { SharedValue, useAnimatedProps, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { getLoadedSongKey } from '../../api/mediaCache';
import { useGlobalAudioPlayer } from '../AudioPlayerContext';
import { BandMemory, freshMemory, toLevels, WAVE_TIMING } from '../tabWave';
import { ClipDetails } from './mixtape';

/**
 * Bouncing bars along the bottom of each album-art tile, bass on the left
 * and treble on the right, each tile following only its own layer.
 *
 * The audio engine splits every layer into 7 frequency bands by itself,
 * before mixing (getTrackBands), so muting one tile never changes another
 * tile's bars. It only does that while bars are on screen
 * (setTrackBandsEnabled), so background listening costs nothing extra.
 * Older builds without it fall back to the whole song's bands, scaled by
 * each layer's loudness.
 *
 * Keeping taps responsive: the JS thread reads the engine 60 times a second
 * and hands over one array of targets. The smoothing (fast rise, slow fall)
 * and drawing both run on the UI thread, so nothing piles up on the thread
 * that handles touches.
 */

// The most tiles the art shows (mixtapeArt's 9-tile layout)
const MAX_TILES = 9;
const BAND_COUNT = 7;
const VALUE_COUNT = MAX_TILES * BAND_COUNT;
// Fallback (older builds): a layer this far below the loudest one is flat
const SHARE_SECONDS = 0.08;
const SHARE_RANGE_DB = 30;
// Smoothing on the UI thread: rise almost at once, fall slowly (seconds)
const RISE_SECONDS = 0.012;
const FALL_SECONDS = 0.09;
// Keep animating this long after music stops, so bars fall away smoothly
const SETTLE_MS = 600;
// Bars on every tile, whatever its size
const BARS_PER_TILE = 9;
// Gap between bars, as a share of each bar's slot (~4pt on a full-width tile)
const GAP_SHARE = 0.11;
// Tallest bar, as a share of the tile's height (capped in points)
const HEIGHT_SHARE = 0.22;
const MAX_BAR_HEIGHT = 48;
// Bars shorter than this aren't drawn, so silence shows nothing
const MIN_BAR_HEIGHT = 1;
// A little independent flicker per bar, so neighbours sharing a band
// don't move as one block (0 = none)
const SHIMMER = 0.25;
// See-through white (22%)
const BAR_COLOR = 'rgba(255,255,255,0.22)';
// Corner rounding at the top of each bar
const BAR_RADIUS = 3;

// More than one album art can be mounted (feed, artist pages): the engine's
// per-layer meter stays on while any of them is showing bars
let trackBandUsers = 0;
const useTrackBandMeter = (active: boolean) => {
    useEffect(() => {
        const set = NativeAudioInterfaceModule.setTrackBandsEnabled;
        if (!active || !set) return;
        trackBandUsers += 1;
        if (trackBandUsers === 1) set(true);
        return () => {
            trackBandUsers -= 1;
            if (trackBandUsers === 0) set(false);
        };
    }, [active]);
};

const zeros = () => new Array(VALUE_COUNT).fill(0);

/**
 * Seven band levels (0..1) per tile, flat: tile after tile. Smoothed on the
 * UI thread. Plus a clock (seconds) for the shimmer.
 */
export function useTileBands(clips: ClipDetails[], enabled: boolean): { values: SharedValue<number[]>; clock: SharedValue<number> } {
    const player = useGlobalAudioPlayer();
    const isFocused = useIsFocused();
    // Targets from the engine (JS thread writes) and what's drawn (UI thread)
    const targets = useSharedValue<number[]>(zeros());
    const values = useSharedValue<number[]>(zeros());
    const clock = useSharedValue(0);

    // Which engine track each tile plays: the player loads only clips with
    // audio, in this order (see the player controls' loadSong)
    const songKey = clips.map((clip) => clip.streamUri).join(',');
    const trackOfTile = (() => {
        let track = 0;
        return clips.map((clip) => (clip.streamUri ? track++ : -1));
    })();
    const enabledKey = clips.map((c) => c.enabled).join(',');
    const live = enabled && player.isPlaying && isFocused;

    useTrackBandMeter(live);

    // Smoothing and the shimmer clock, every frame, on the UI thread
    const frame = useFrameCallback((info) => {
        'worklet';
        const dt = Math.min((info.timeSincePreviousFrame ?? 16) / 1000, 0.1);
        const riseK = 1 - Math.exp(-dt / RISE_SECONDS);
        const fallK = 1 - Math.exp(-dt / FALL_SECONDS);
        const from = values.value;
        const to = targets.value;
        const next = new Array(VALUE_COUNT);
        for (let i = 0; i < VALUE_COUNT; i++) {
            const v = from[i];
            const t = to[i];
            next[i] = v + (t - v) * (t > v ? riseK : fallK);
        }
        values.value = next;
        clock.value = clock.value + dt;
    }, false);

    useEffect(() => {
        if (!enabled) return;
        const getTrackBands = NativeAudioInterfaceModule.getTrackBands;
        const getTrackLevels = NativeAudioInterfaceModule.getTrackLevels;
        const getLevels = NativeAudioInterfaceModule.getLevels;

        if (!live || !getLevels) {
            // Let the bars fall away, then stop animating
            targets.value = zeros();
            frame.setActive(AppState.currentState === 'active');
            const settle = setTimeout(() => frame.setActive(false), SETTLE_MS);
            return () => clearTimeout(settle);
        }

        const { POLL_MS, LATENCY_CHECK_MS, MAX_LATENCY_MS } = WAVE_TIMING;
        // Each tile's bands, against that tile's own recent peaks
        const tileMemory: BandMemory[] = Array.from({ length: MAX_TILES }, freshMemory);
        const mixMemory = freshMemory();
        const share = new Array(MAX_TILES).fill(0);
        const getOutputLatency = NativeAudioInterfaceModule.getOutputLatency;
        let latencyMs = 0;
        let latencyCheckedAt = 0;
        // Readings wait out the output latency (Bluetooth), so the bars
        // move with what you hear
        const queue: { at: number; values: number[] }[] = [];
        let lastRead = Date.now();
        let timer: ReturnType<typeof setInterval> | null = null;

        const read = (dt: number): number[] => {
            // Another screen's song is in the player: nothing here
            if (getLoadedSongKey() !== songKey) return zeros();
            const out: number[] = [];
            const perLayer = getTrackBands?.() ?? [];
            if (perLayer.length > 0) {
                // Each tile from its own layer only
                for (let t = 0; t < MAX_TILES; t++) {
                    const track = trackOfTile[t] ?? -1;
                    const raw = track >= 0 ? perLayer.slice(track * BAND_COUNT, (track + 1) * BAND_COUNT) : [];
                    const levels = raw.length === BAND_COUNT ? toLevels(raw, tileMemory[t], dt) : new Array(BAND_COUNT).fill(0);
                    out.push(...levels);
                }
                return out;
            }
            // Older builds: the whole song's bands, scaled by each layer's
            // loudness against the loudest layer
            const mix = toLevels(getLevels() ?? [], mixMemory, dt);
            const raw = getTrackLevels?.() ?? null;
            const loudest = raw ? Math.max(...raw, 1e-6) : 1;
            const k = 1 - Math.exp(-dt / SHARE_SECONDS);
            for (let t = 0; t < MAX_TILES; t++) {
                const track = trackOfTile[t] ?? -1;
                let target = 0;
                if (track >= 0) {
                    if (raw) {
                        const level = track < raw.length ? raw[track] : 0;
                        const below = 20 * Math.log10(Math.max(level, 1e-6) / loudest);
                        target = Math.min(1, Math.max(0, 1 + below / SHARE_RANGE_DB));
                    } else {
                        target = clips[t]?.enabled ? 1 : 0;
                    }
                }
                share[t] += (target - share[t]) * k;
                for (let b = 0; b < BAND_COUNT; b++) out.push(mix[b] * share[t]);
            }
            return out;
        };

        const tick = () => {
            try {
                const now = Date.now();
                const dt = Math.min((now - lastRead) / 1000, 0.25);
                lastRead = now;
                if (getOutputLatency && now - latencyCheckedAt > LATENCY_CHECK_MS) {
                    latencyCheckedAt = now;
                    latencyMs = Math.min(Math.max((getOutputLatency() ?? 0) * 1000, 0), MAX_LATENCY_MS);
                }
                queue.push({ at: now, values: read(dt) });
                let due: number[] | null = null;
                while (queue.length > 0 && now - queue[0].at >= latencyMs) due = queue.shift()!.values;
                // One hand-over per reading; the UI thread does the rest
                if (due) targets.value = due;
            } catch {
                // A missed read just skips a frame
            }
        };
        const start = () => {
            if (timer) return;
            lastRead = Date.now();
            timer = setInterval(tick, POLL_MS);
            frame.setActive(true);
        };
        const stopReading = () => {
            if (timer) clearInterval(timer);
            timer = null;
        };

        // Music keeps playing in the background: don't draw what nobody sees
        if (AppState.currentState === 'active') start();
        const sub = AppState.addEventListener('change', (state) => {
            if (state === 'active') {
                start();
            } else {
                stopReading();
                frame.setActive(false);
            }
        });
        return () => {
            // The next run (paused, or a new song) decides about animating
            stopReading();
            sub.remove();
        };
    }, [enabled, live, songKey, enabledKey]);

    return { values, clock };
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** The row of bars along the bottom of one tile, drawn as one shape */
export function TileBars({ tileWidth, tileHeight, tile, values, clock }: {
    tileWidth: number;
    tileHeight: number;
    tile: number; // which tile's bands to show
    values: SharedValue<number[]>;
    clock: SharedValue<number>;
}) {
    // Always BARS_PER_TILE bars, whatever the tile's size: smaller tiles get
    // narrower bars. The gap scales with them (4pt on a full-width tile).
    const count = BARS_PER_TILE;
    const gap = (tileWidth / count) * GAP_SHARE;
    const barWidth = (tileWidth - (count - 1) * gap) / count;
    const maxHeight = Math.min(MAX_BAR_HEIGHT, Math.max(8, tileHeight * HEIGHT_SHARE));
    // The bars stand on the tile's bottom edge
    const baseY = tileHeight;
    const offset = tile * BAND_COUNT;

    const animatedProps = useAnimatedProps(() => {
        const all = values.value;
        const t = clock.value;
        let d = '';
        for (let i = 0; i < count; i++) {
            // Where this bar falls across the 7 bands, bass to treble
            const p = (i / (count - 1)) * (BAND_COUNT - 1);
            const lo = Math.floor(p);
            const hi = Math.min(lo + 1, BAND_COUNT - 1);
            const a = all[offset + lo] ?? 0;
            const b = all[offset + hi] ?? 0;
            const level = a + (b - a) * (p - lo);
            // Each bar flickers at its own speed, only while it's up
            const flicker = 1 - SHIMMER + SHIMMER * (0.5 + 0.5 * Math.sin(t * (5 + (i % 7) * 1.3) + i * 2.1));
            const h = maxHeight * Math.min(1, level * flicker);
            // No sound: no bar at all (not even a dot)
            if (h < MIN_BAR_HEIGHT) continue;
            const x = i * (barWidth + gap);
            // Slightly rounded top corners; the bottom stands flat on the
            // tile's edge
            const r = Math.min(BAR_RADIUS, barWidth / 2, h / 2);
            const top = baseY - h;
            const right = x + barWidth;
            d += `M${x.toFixed(2)} ${baseY.toFixed(1)}`
                + `V${(top + r).toFixed(1)}Q${x.toFixed(2)} ${top.toFixed(1)} ${(x + r).toFixed(2)} ${top.toFixed(1)}`
                + `H${(right - r).toFixed(2)}Q${right.toFixed(2)} ${top.toFixed(1)} ${right.toFixed(2)} ${(top + r).toFixed(1)}`
                + `V${baseY.toFixed(1)}Z`;
        }
        // An empty shape when every bar is silent
        return { d: d || 'M0 0' };
    });

    // The wrapping View passes taps through to the tile below (tapping a
    // tile mutes its layer). pointerEvents on the Svg itself is ignored on
    // iOS, so the bars were swallowing those taps.
    return (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: tileWidth, height: tileHeight }}>
            <Svg width={tileWidth} height={tileHeight}>
                <AnimatedPath animatedProps={animatedProps} fill={BAR_COLOR} />
            </Svg>
        </View>
    );
}
