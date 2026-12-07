import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { ReactNode, useEffect } from 'react';
import { AppState } from 'react-native';
import Animated, { Easing, SharedValue, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useGlobalAudioPlayer } from './AudioPlayerContext';

/**
 * The tab bar's moving outline. A plain rounded rectangle when nothing
 * plays; while music plays, its top edge rises in seven crests that follow
 * the audio engine's levels, and its bottom edge mirrors them downward.
 *
 * Cost: the engine measures 7 frequency bands as it plays (a few
 * multiplies per sample). Here, levels are read about 60 times a second,
 * only while music plays with the app open, and the outline is redrawn on
 * the UI thread. The bar's shadow lives in a separate, still SVG, so its
 * blur is never redrawn.
 */

// The tab bar's color: a soft light gray (pure white pulled too much
// attention on the dark screens). The wave uses it too.
export const PILL_COLOR = 'rgb(200,200,200)';

const BAND_COUNT = 7;
// How often to read the levels while playing: every frame (60 a second), so
// a beat shows up at most one frame late
const POLL_MS = 16;
// Tallest a crest can rise
export const WAVE_MAX_HEIGHT = 10;
// The original visualizer's wave (visualizer.tsx), unchanged
const WAVE_COUNT = 7; // full crests
const POINTS_PER_WAVE = 40;
const WAVE_LENGTH = 60;
const WAVE_CLIP_COUNT = WAVE_COUNT + 1;
const WAVE_CLIP_WIDTH = WAVE_LENGTH * WAVE_CLIP_COUNT; // 480
const TOTAL_POINTS = POINTS_PER_WAVE * WAVE_CLIP_COUNT; // 320
// Only crests 2-4 (bass, mid, treble) move, and their heights blend in
// from crest 1 and out by crest 5, so the moving part runs from point 40 to
// 200. Its center, point 120, is placed in the middle of the bar's edge.
// (The original used a fixed offset of 305, which sat it right of center.)
const MOVING_CENTER = (POINTS_PER_WAVE * 1 + POINTS_PER_WAVE * 5) / 2; // 120
// Ease to flat over this many points at each end (the bar's corners)
const END_EASE = 12;
// Points around the outline (more = smoother curve, a little more work)
const POINTS = 240;
// --- Turning the engine's levels into crest heights ---
// Each band is measured against its own recent peak, in decibels, so every
// song uses the full range: loud tracks don't sit pinned at the top and
// quiet ones still move.
const RANGE_DB = 30; // how far below the recent peak counts as silent
const PEAK_FALL_DB_PER_SEC = 6; // the remembered peak fades this fast
const MIN_PEAK_DB = -50; // below this, treat the band as silent
// Beats: a level jumping above its own recent average pops the crest up
// extra, so the wave reacts to hits instead of just sitting high
const AVERAGE_SECONDS = 0.4;
const STEADY_SHARE = 0.45; // how much of the plain level shows
const BEAT_BOOST = 1.3; // how strongly a jump above average pops
// Rise almost at once and fall slowly, like a VU meter, so beats land on
// time (a slower rise made hits look late)
const RISE_MS = 20;
const FALL_MS = 200;
// Output latency: recheck this often, and never hold readings longer than this
const LATENCY_CHECK_MS = 2000;
const MAX_LATENCY_MS = 400;

const AnimatedPath = Animated.createAnimatedComponent(Path);

export type BandMemory = { peakDb: number[]; average: number[] };

export const freshMemory = (): BandMemory => ({
    peakDb: new Array(BAND_COUNT).fill(MIN_PEAK_DB),
    average: new Array(BAND_COUNT).fill(0),
});

/**
 * The 7 crest heights in points, the way the original fed its visualizer:
 * [0, 0, bass, mid, treble, 0, 0]. Only the middle crests move.
 * `memory` carries each band's recent peak and average between reads.
 */
export const toHeights = (raw: number[], memory: BandMemory, dtSeconds: number) => {
    const levels = toLevels(raw, memory, dtSeconds);
    const bass = (levels[0] + levels[1]) / 2;
    const mid = (levels[2] + levels[3] + levels[4]) / 3;
    const treble = (levels[5] + levels[6]) / 2;
    return [0, 0, bass, mid, treble, 0, 0].map((v) => v * WAVE_MAX_HEIGHT);
};

/** All 7 bands, bass first, each 0..1 against its own recent peak */
export const toLevels = (raw: number[], memory: BandMemory, dtSeconds: number) => {
    const averageK = 1 - Math.exp(-dtSeconds / AVERAGE_SECONDS);
    return Array.from({ length: BAND_COUNT }, (_, b) => {
        const db = 20 * Math.log10(Math.max(raw[b] ?? 0, 1e-6));
        // Remember the loudest recent level, fading slowly
        const peak = Math.max(db, memory.peakDb[b] - PEAK_FALL_DB_PER_SEC * dtSeconds, MIN_PEAK_DB);
        memory.peakDb[b] = peak;
        // 0 = RANGE_DB below the recent peak, 1 = at it
        const level = Math.min(1, Math.max(0, (db - (peak - RANGE_DB)) / RANGE_DB));
        const average = memory.average[b] + (level - memory.average[b]) * averageK;
        memory.average[b] = average;
        const beat = Math.max(0, level - average);
        return Math.min(1, STEADY_SHARE * level + BEAT_BOOST * beat);
    });
};

/**
 * One animated value per band (0..1), following the music while it plays
 * and easing back to 0 when it stops.
 */
function useBandLevels(): SharedValue<number>[] {
    const player = useGlobalAudioPlayer();
    const b0 = useSharedValue(0), b1 = useSharedValue(0), b2 = useSharedValue(0), b3 = useSharedValue(0);
    const b4 = useSharedValue(0), b5 = useSharedValue(0), b6 = useSharedValue(0);
    const bands = [b0, b1, b2, b3, b4, b5, b6];

    useEffect(() => {
        const setAll = (heights: number[], duration: number) => {
            bands.forEach((band, i) => {
                band.value = withTiming(heights[i], { duration, easing: Easing.linear });
            });
        };
        // Rise quickly to a higher value, fall slowly to a lower one.
        // Compared with the last target, kept here (reading an animated
        // value from this thread can be stale).
        const lastTarget = new Array(BAND_COUNT).fill(0);
        const follow = (heights: number[]) => {
            bands.forEach((band, i) => {
                const rising = heights[i] > lastTarget[i];
                lastTarget[i] = heights[i];
                band.value = withTiming(heights[i], {
                    duration: rising ? RISE_MS : FALL_MS,
                    easing: rising ? Easing.out(Easing.quad) : Easing.linear,
                });
            });
        };

        // Older builds don't have the level meter: stay still
        const getLevels = NativeAudioInterfaceModule.getLevels;
        if (!player.isPlaying || !getLevels) {
            setAll(new Array(BAND_COUNT).fill(0), 250);
            return;
        }

        let timer: ReturnType<typeof setInterval> | null = null;
        // Each song (each play) starts measuring fresh
        const memory = freshMemory();
        let lastRead = Date.now();

        // The engine measures sound as it renders it, before it reaches your
        // ears (by a lot on Bluetooth). Readings wait in this queue for that
        // long, so the wave moves with what you hear. Rechecked now and then,
        // since the route can change (e.g. AirPods connecting).
        const getOutputLatency = NativeAudioInterfaceModule.getOutputLatency;
        let latencyMs = 0;
        let latencyCheckedAt = 0;
        const queue: { at: number; heights: number[] }[] = [];

        const start = () => {
            if (timer) return;
            lastRead = Date.now();
            timer = setInterval(() => {
                try {
                    const now = Date.now();
                    const dt = Math.min((now - lastRead) / 1000, 0.25);
                    lastRead = now;
                    if (getOutputLatency && now - latencyCheckedAt > LATENCY_CHECK_MS) {
                        latencyCheckedAt = now;
                        latencyMs = Math.min(Math.max((getOutputLatency() ?? 0) * 1000, 0), MAX_LATENCY_MS);
                    }
                    queue.push({ at: now, heights: toHeights(getLevels() ?? [], memory, dt) });
                    // Show the newest reading that's old enough to be heard now
                    let due: number[] | null = null;
                    while (queue.length > 0 && now - queue[0].at >= latencyMs) {
                        due = queue.shift()!.heights;
                    }
                    if (due) follow(due);
                } catch {
                    // A missed read just skips a frame
                }
            }, POLL_MS);
        };
        const stop = () => {
            if (timer) clearInterval(timer);
            timer = null;
        };

        // The app keeps playing in the background: don't read levels nobody sees
        if (AppState.currentState === 'active') start();
        const sub = AppState.addEventListener('change', (state) => (state === 'active' ? start() : stop()));
        return () => {
            stop();
            sub.remove();
        };
    }, [player.isPlaying]);

    return bands;
}

type Props = {
    width: number; // the bar's size, without the wave
    height: number;
    radius: number; // corner radius
    margin: number; // room around the bar in the canvas (>= WAVE_MAX_HEIGHT)
    defs?: ReactNode; // e.g. the icon cut-out mask
    mask?: string; // e.g. 'url(#tabIconHoles)'
    color?: string; // fill (default PILL_COLOR)
};

/**
 * The bar's shape, drawn in a canvas `margin` larger than the bar on every
 * side, with its edge pushed outward by the music.
 */
export function PillWave(props: Props) {
    const bands = useBandLevels();
    return <WaveOutline {...props} bands={bands} />;
}

/** Output latency handling and timings, shared with the album-art tiles */
export const WAVE_TIMING = { POLL_MS, RISE_MS, FALL_MS, LATENCY_CHECK_MS, MAX_LATENCY_MS };

/**
 * The tab bar's wave drawing, driven by any 7 crest heights (in points,
 * at scale 1). `scale` shrinks or grows the crests' length and height
 * together, so a smaller shape (an album-art tile) shows the same wave.
 */
export function WaveOutline({ width, height, radius, margin, defs, mask, color = PILL_COLOR, bands, scale = 1, heightScale = 1, position }: Props & {
    bands: SharedValue<number>[];
    // Crest length (1 = the bar's 60pt crests)
    scale?: number;
    // Crest height (1 = the bar's, up to WAVE_MAX_HEIGHT)
    heightScale?: number;
    // Where the shape's top-left sits in its parent (default 0, 0)
    position?: { left: number; top: number };
}) {
    const [b0, b1, b2, b3, b4, b5, b6] = bands;
    const waveClipWidth = WAVE_CLIP_WIDTH * scale;
    const endEase = END_EASE * scale;

    const animatedProps = useAnimatedProps(() => {
        // The 7 crest heights, as the original fed them:
        // [0, 0, bass, mid, treble, 0, 0]
        const crests = [b0.value, b1.value, b2.value, b3.value, b4.value, b5.value, b6.value].map((v) => v * heightScale);
        const r = Math.min(radius, width / 2, height / 2);
        const straightX = width - 2 * r;
        const straightY = height - 2 * r;
        const arc = (Math.PI * r) / 2;
        const perimeter = 2 * straightX + 2 * straightY + 4 * arc;

        let d = '';
        for (let i = 0; i < POINTS; i++) {
            // Walk the edge clockwise from the top-left, by distance
            let s = (i / POINTS) * perimeter;
            let x = 0, y = 0, nx = 0, ny = 0;
            if (s < straightX) { // top
                x = r + s; y = 0; nx = 0; ny = -1;
            } else if ((s -= straightX) < arc) { // top-right corner
                const a = -Math.PI / 2 + s / r;
                x = width - r + r * Math.cos(a); y = r + r * Math.sin(a); nx = Math.cos(a); ny = Math.sin(a);
            } else if ((s -= arc) < straightY) { // right
                x = width; y = r + s; nx = 1; ny = 0;
            } else if ((s -= straightY) < arc) { // bottom-right corner
                const a = s / r;
                x = width - r + r * Math.cos(a); y = height - r + r * Math.sin(a); nx = Math.cos(a); ny = Math.sin(a);
            } else if ((s -= arc) < straightX) { // bottom
                x = width - r - s; y = height; nx = 0; ny = 1;
            } else if ((s -= straightX) < arc) { // bottom-left corner
                const a = Math.PI / 2 + s / r;
                x = r + r * Math.cos(a); y = height - r + r * Math.sin(a); nx = Math.cos(a); ny = Math.sin(a);
            } else if ((s -= arc) < straightY) { // left
                x = 0; y = height - r - s; nx = -1; ny = 0;
            } else { // top-left corner
                s -= straightY;
                const a = Math.PI + s / r;
                x = r + r * Math.cos(a); y = r + r * Math.sin(a); nx = Math.cos(a); ny = Math.sin(a);
            }

            // Only the flat top and bottom edges move; the bottom mirrors the
            // top. The wave is the original visualizer's (visualizer.tsx):
            // 7 crests of 60pt, 40 points each, a sine per crest whose
            // height blends from one crest's value to the next across it,
            // shifted so the moving crests sit centered on the edge.
            let push = 0;
            if (ny !== 0 && nx === 0 && straightX > 0) {
                const along = x - r; // 0..straightX across the flat edge
                // Point index in the original's 320-point, 480pt-wide wave
                const k = (along / waveClipWidth) * TOTAL_POINTS;
                // Offset so the moving crests' center lands mid-edge
                const offset = MOVING_CENTER - (straightX / 2 / waveClipWidth) * TOTAL_POINTS;
                const j = (((k + offset) % TOTAL_POINTS) + TOTAL_POINTS) % TOTAL_POINTS;
                const crestIndex = Math.floor((j % (POINTS_PER_WAVE * WAVE_COUNT)) / POINTS_PER_WAVE);
                const nextCrestIndex = Math.min(crestIndex + 1, WAVE_COUNT - 1);
                const t = (j % POINTS_PER_WAVE) / POINTS_PER_WAVE;
                const amplitude = crests[crestIndex] * (1 - t) + crests[nextCrestIndex] * t;
                const yBase = (Math.sin((j / POINTS_PER_WAVE) * 2 * Math.PI) + 1) / 2;
                // Ease to flat over the last few points before each corner, so
                // the rounded ends don't jump (the original ran off-screen)
                const taper = Math.min(1, along / endEase, (straightX - along) / endEase);
                push = yBase * amplitude * taper;
            }

            const px = margin + x + nx * push;
            const py = margin + y + ny * push;
            d += (i === 0 ? 'M' : ' L') + px.toFixed(1) + ' ' + py.toFixed(1);
        }
        return { d: d + ' Z' };
    });

    return (
        <Svg
            width={width + margin * 2}
            height={height + margin * 2}
            style={{ position: 'absolute', left: (position?.left ?? 0) - margin, top: (position?.top ?? 0) - margin }}
            pointerEvents="none"
        >
            {defs}
            <AnimatedPath animatedProps={animatedProps} fill={color} mask={mask} />
        </Svg>
    );
}
