import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import { AppState, View } from 'react-native';
import Animated, { Easing, SharedValue, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { getLoadedSongKey } from '../../api/mediaCache';
import { useGlobalAudioPlayer } from '../AudioPlayerContext';
import { freshMemory, toLevels, WAVE_TIMING } from '../tabWave';
import { ClipDetails } from './mixtape';

/**
 * A row of small bouncing bars across the bottom of each album-art tile,
 * like a spectrum: bass on the left, treble on the right.
 *
 * The audio engine measures the song in 7 frequency bands; the bars are
 * spread across them, so neighbouring bars move together. Each tile's bars
 * are scaled by how loud its own layer is right now compared with the
 * loudest layer (the engine meters every layer before mixing,
 * getTrackLevels), so a quiet layer's bars stay low and a muted one's rest
 * at the bottom.
 *
 * Cost: one reading 60 times a second, only while music plays, the screen
 * is in view and the app is open. Each tile's bars are one shape, redrawn
 * on the UI thread, so the bar count barely matters.
 */

// The most tiles the art shows (mixtapeArt's 9-tile layout)
const MAX_TILES = 9;
const BAND_COUNT = 7;
// Layer loudness: how quickly a layer's share follows changes
const SHARE_SECONDS = 0.08;
// A layer this far below the loudest one rests at the bottom
const SHARE_RANGE_DB = 30;
// Bars: width and gap in points, and the most per tile
// Bars across the whole album art (so 3 per tile in the 9-tile layout)
const BARS_ACROSS_ART = 9;
const BAR_GAP = 4;
// Enough for a full-width tile on the largest iPhones

// Tallest bar, as a share of the tile's height (capped in points)
const HEIGHT_SHARE = 0.22;
const MAX_BAR_HEIGHT = 48;
// Bars shorter than this aren't drawn, so silence shows nothing
const MIN_BAR_HEIGHT = 1;
// A little independent flicker per bar, so neighbours sharing a band
// don't move as one block (0 = none)
const SHIMMER = 0.25;
// The same see-through white as the selected song's highlight in the
// artist page list (artist.tsx songRowCurrent)
const BAR_COLOR = 'rgba(255,255,255,0.07)';
// Corner rounding at the top of each bar
const BAR_RADIUS = 3;

/**
 * Seven band levels (0..1) per tile, following the music while it plays
 * and easing to 0 when it stops, plus a clock (seconds) for the shimmer.
 */
export function useTileBands(clips: ClipDetails[], enabled: boolean): { tiles: SharedValue<number>[][]; clock: SharedValue<number> } {
    const player = useGlobalAudioPlayer();
    const isFocused = useIsFocused();
    // Fixed count, so hooks run in the same order every render
    const values = Array.from({ length: MAX_TILES * BAND_COUNT }, () => useSharedValue(0));
    const tiles = Array.from({ length: MAX_TILES }, (_, t) => values.slice(t * BAND_COUNT, (t + 1) * BAND_COUNT));
    const clock = useSharedValue(0);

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
        // Readings wait out the output latency (Bluetooth), so the bars
        // move with what you hear
        const queue: { at: number; levels: number[] }[] = [];
        let lastRead = Date.now();
        let timer: ReturnType<typeof setInterval> | null = null;

        const tick = () => {
            try {
                const now = Date.now();
                const dt = Math.min((now - lastRead) / 1000, 0.25);
                lastRead = now;
                clock.value = clock.value + dt;
                if (getOutputLatency && now - latencyCheckedAt > LATENCY_CHECK_MS) {
                    latencyCheckedAt = now;
                    latencyMs = Math.min(Math.max((getOutputLatency() ?? 0) * 1000, 0), MAX_LATENCY_MS);
                }
                // Another screen's song is in the player: rest at the bottom
                const ours = getLoadedSongKey() === songKey;
                const bands = ours ? toLevels(getLevels() ?? [], memory, dt) : new Array(BAND_COUNT).fill(0);
                // Each layer's loudness against the loudest one. Builds
                // without the per-layer meter treat every unmuted layer as full.
                const raw = ours && getTrackLevels ? (getTrackLevels() ?? []) : null;
                const loudest = raw ? Math.max(...raw, 1e-6) : 1;
                const k = 1 - Math.exp(-dt / SHARE_SECONDS);
                const levels: number[] = [];
                for (let t = 0; t < MAX_TILES; t++) {
                    const track = trackOfTile[t] ?? -1;
                    let target = 0;
                    if (track >= 0) {
                        if (raw) {
                            // In decibels below the loudest layer: 0 dB = full,
                            // SHARE_RANGE_DB or more below = flat
                            const level = track < raw.length ? raw[track] : 0;
                            const below = 20 * Math.log10(Math.max(level, 1e-6) / loudest);
                            target = Math.min(1, Math.max(0, 1 + below / SHARE_RANGE_DB));
                        } else {
                            target = clips[t]?.enabled ? 1 : 0;
                        }
                    }
                    share[t] += (target - share[t]) * k;
                    for (let b = 0; b < BAND_COUNT; b++) levels.push(bands[b] * share[t]);
                }
                queue.push({ at: now, levels });
                let due: number[] | null = null;
                while (queue.length > 0 && now - queue[0].at >= latencyMs) due = queue.shift()!.levels;
                if (!due) return;
                due.forEach((level, i) => {
                    // Rise quickly, fall slowly, like a VU meter
                    const rising = level > lastTarget[i];
                    lastTarget[i] = level;
                    values[i].value = withTiming(level, {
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

    return { tiles, clock };
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** The row of bars across the bottom of one tile, drawn as one shape */
export function TileBars({ tileWidth, tileHeight, artWidth, bands, clock }: {
    // The whole album art's width: bars are sized against it, so every
    // tile's bars are the same width (BARS_ACROSS_ART across the full art)
    artWidth: number;
    tileWidth: number;
    tileHeight: number;
    bands: SharedValue<number>[];
    clock: SharedValue<number>;
}) {
    // Edge to edge: as many ~3pt bars as fit, then stretched a touch so the
    // row fills the tile's whole width exactly
    // 9 across the whole art: a full-width tile has 9, a third-width tile
    // (the 9-tile layout) has 3, a half-width tile ~4-5
    const count = Math.max(1, Math.round((BARS_ACROSS_ART * tileWidth) / Math.max(artWidth, 1)));
    const barWidth = (tileWidth - (count - 1) * BAR_GAP) / count;
    const startX = 0;
    const maxHeight = Math.min(MAX_BAR_HEIGHT, Math.max(8, tileHeight * HEIGHT_SHARE));
    // The bars stand on the tile's bottom edge
    const baseY = tileHeight;
    const [b0, b1, b2, b3, b4, b5, b6] = bands;

    const animatedProps = useAnimatedProps(() => {
        const levels = [b0.value, b1.value, b2.value, b3.value, b4.value, b5.value, b6.value];
        const t = clock.value;
        let d = '';
        for (let i = 0; i < count; i++) {
            // Where this bar falls across the 7 bands, bass to treble
            const p = count === 1 ? 0 : (i / (count - 1)) * (BAND_COUNT - 1);
            const lo = Math.floor(p);
            const hi = Math.min(lo + 1, BAND_COUNT - 1);
            const level = levels[lo] + (levels[hi] - levels[lo]) * (p - lo);
            // Each bar flickers at its own speed, only while it's up
            const flicker = 1 - SHIMMER + SHIMMER * (0.5 + 0.5 * Math.sin(t * (5 + (i % 7) * 1.3) + i * 2.1));
            const h = maxHeight * Math.min(1, level * flicker);
            // No sound: no bar at all (not even a dot)
            if (h < MIN_BAR_HEIGHT) continue;
            const x = startX + i * (barWidth + BAR_GAP);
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
