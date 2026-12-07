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
 * A Trap Nation-style ring on each album-art tile, pointing inward: a white
 * band along the tile's inside edge whose inner outline swells with the
 * music, with fainter white copies reaching a little further in on loud hits.
 * Quiet: a thin white line. Silence: nothing.
 *
 * Shape: the song's 7 frequency bands (the engine measures the mix) run
 * around the tile, mirrored left and right, bass at the top and treble at
 * the bottom. Size: the tile's own layer (the engine meters every layer
 * before mixing, getTrackLevels), against its own recent peak, so each
 * tile swells with its layer and a muted tile shows nothing.
 *
 * Cost: one reading 60 times a second, only while music plays, the screen
 * is in view and the app is open. Each tile redraws a few outlines on the
 * UI thread.
 */

// The most tiles the art shows (mixtapeArt's 9-tile layout)
const MAX_TILES = 9;
const BAND_COUNT = 7;
// Per-layer loudness, against the layer's own recent peak
const RANGE_DB = 30;
const PEAK_FALL_DB_PER_SEC = 6;
const MIN_PEAK_DB = -50;
const AVERAGE_SECONDS = 0.4;
const STEADY_SHARE = 0.55;
const BEAT_BOOST = 1.2;
const RISE_MS = 25;
const FALL_MS = 220;
// Ring: the thin line at the edge while it plays, and how far the music
// can push it in (share of the tile's smaller side, capped in points)
const BASE_WIDTH = 2;
const SWELL_SHARE = 0.14;
const MAX_SWELL = 28;
// How much the frequency shape shows in the outline (0 = even all round)
const SHAPE_SHARE = 0.75;
// Points around the outline (more = smoother)
const POINTS = 96;
const RADIUS = 5;
// See-through white copies behind the solid white band, deepest (and
// faintest) first: each reaches further in and is turned a little around
// the tile, like Trap Nation's fringe, but all white
const ECHOES = [
    { color: 'rgba(255,255,255,0.08)', reach: 1.5, turn: 0.012 },
    { color: 'rgba(255,255,255,0.12)', reach: 1.38, turn: 0.009 },
    { color: 'rgba(255,255,255,0.18)', reach: 1.27, turn: 0.006 },
    { color: 'rgba(255,255,255,0.26)', reach: 1.18, turn: 0.004 },
    { color: 'rgba(255,255,255,0.36)', reach: 1.1, turn: 0.002 },
];
const RING_COLOR = '#fff';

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
 * Per tile: its layer's level (0..1) and the song's 7 band levels (0..1),
 * following the music while it plays and easing to 0 when it stops.
 */
export function useTileRings(clips: ClipDetails[], enabled: boolean): { levels: SharedValue<number>[]; bands: SharedValue<number>[] } {
    const player = useGlobalAudioPlayer();
    const isFocused = useIsFocused();
    // Fixed counts, so hooks run in the same order every render
    const levels = Array.from({ length: MAX_TILES }, () => useSharedValue(0));
    const bands = Array.from({ length: BAND_COUNT }, () => useSharedValue(0));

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
        const all = [...levels, ...bands];
        if (!player.isPlaying || !isFocused || !getLevels) {
            all.forEach((v) => { v.value = withTiming(0, { duration: 250, easing: Easing.linear }); });
            return;
        }

        const { POLL_MS, LATENCY_CHECK_MS, MAX_LATENCY_MS } = WAVE_TIMING;
        const memory: Memory = {
            peakDb: new Array(MAX_TILES).fill(MIN_PEAK_DB),
            average: new Array(MAX_TILES).fill(0),
        };
        const mixMemory = freshMemory();
        const lastTarget = new Array(all.length).fill(0);
        const getOutputLatency = NativeAudioInterfaceModule.getOutputLatency;
        let latencyMs = 0;
        let latencyCheckedAt = 0;
        // Readings wait out the output latency (Bluetooth), so the rings
        // move with what you hear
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
                // Another screen's song is in the player: nothing here
                const ours = getLoadedSongKey() === songKey;
                const mix = ours ? toLevels(getLevels() ?? [], mixMemory, dt) : new Array(BAND_COUNT).fill(0);
                let tileValues: number[];
                if (!ours) {
                    tileValues = new Array(MAX_TILES).fill(0);
                } else if (getTrackLevels) {
                    const raw = getTrackLevels() ?? [];
                    tileValues = Array.from({ length: MAX_TILES }, (_, t) => {
                        const track = trackOfTile[t] ?? -1;
                        return track >= 0 && track < raw.length ? toLevel(raw[track], memory, t, dt) : 0;
                    });
                } else {
                    // Builds without the per-layer meter: every unmuted tile
                    // follows the whole song
                    const average = mix.reduce((a, b) => a + b, 0) / BAND_COUNT;
                    tileValues = Array.from({ length: MAX_TILES }, (_, t) =>
                        clips[t]?.enabled && (trackOfTile[t] ?? -1) >= 0 ? average : 0);
                }
                queue.push({ at: now, values: [...tileValues, ...mix] });
                let due: number[] | null = null;
                while (queue.length > 0 && now - queue[0].at >= latencyMs) due = queue.shift()!.values;
                if (!due) return;
                due.forEach((value, i) => {
                    const rising = value > lastTarget[i];
                    lastTarget[i] = value;
                    all[i].value = withTiming(value, {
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

    return { levels, bands };
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * One outline of the ring: the tile's edge, plus an inner edge pushed in
 * by the music (`reach` scales the push, `turn` rotates the shape around
 * the tile), filled between the two.
 */
function RingLayer({ width, height, level, bands, color, reach, turn, maxSwell }: {
    width: number;
    height: number;
    level: SharedValue<number>;
    bands: SharedValue<number>[];
    color: string;
    reach: number;
    turn: number;
    maxSwell: number;
}) {
    const [b0, b1, b2, b3, b4, b5, b6] = bands;
    const animatedProps = useAnimatedProps(() => {
        const l = level.value;
        // Silence: no ring at all
        if (l < 0.02) return { d: 'M0 0' };
        const spectrum = [b0.value, b1.value, b2.value, b3.value, b4.value, b5.value, b6.value];
        const w = width;
        const h = height;
        const cx = w / 2;
        const cy = h / 2;
        const perimeter = 2 * (w + h);

        // Outer edge: the tile's rounded rectangle, clockwise
        const r = Math.min(RADIUS, w / 2, h / 2);
        let d = `M${r} 0H${w - r}Q${w} 0 ${w} ${r}V${h - r}Q${w} ${h} ${w - r} ${h}H${r}Q0 ${h} 0 ${h - r}V${r}Q0 0 ${r} 0Z`;

        // Inner edge: walk the perimeter from the top centre, pushing each
        // point toward the centre by the music
        for (let i = 0; i <= POINTS; i++) {
            const u = i / POINTS;
            // Distance along the edge from the top centre, clockwise
            let s = (((u + turn) % 1) * perimeter + w / 2) % perimeter;
            let x: number, y: number;
            if (s < w) { x = s; y = 0; }
            else if ((s -= w) < h) { x = w; y = s; }
            else if ((s -= h) < w) { x = w - s; y = h; }
            else { s -= w; x = 0; y = h - s; }

            // Mirrored: 0 at the top centre, 1 at the bottom centre
            const m = u < 0.5 ? u * 2 : (1 - u) * 2;
            // Smoothly between bands, bass at the top to treble at the bottom
            const p = m * (BAND_COUNT - 1);
            const lo = Math.floor(p);
            const hi = Math.min(lo + 1, BAND_COUNT - 1);
            const f = p - lo;
            const ease = (1 - Math.cos(f * Math.PI)) / 2;
            const band = spectrum[lo] + (spectrum[hi] - spectrum[lo]) * ease;

            const shape = 1 - SHAPE_SHARE + SHAPE_SHARE * band;
            const depth = (BASE_WIDTH + maxSwell * l * shape) * reach;

            // Toward the centre, so the inner outline stays smooth at corners
            const dx = cx - x;
            const dy = cy - y;
            const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
            const px = x + (dx / len) * depth;
            const py = y + (dy / len) * depth;
            d += `${i === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`;
        }
        return { d: d + 'Z' };
    });

    return <AnimatedPath animatedProps={animatedProps} fill={color} fillRule="evenodd" />;
}

/**
 * The ring on one tile: the faint white copies first (behind), the solid
 * white band on top. Fills the tile; taps pass through to it (tapping a tile mutes its
 * layer).
 */
export function TileRing({ width, height, level, bands }: {
    width: number;
    height: number;
    level: SharedValue<number>;
    bands: SharedValue<number>[];
}) {
    const maxSwell = Math.min(MAX_SWELL, Math.min(width, height) * SWELL_SHARE);
    return (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height }}>
            <Svg width={width} height={height}>
                {ECHOES.map((echo) => (
                    <RingLayer
                        key={echo.color}
                        width={width}
                        height={height}
                        level={level}
                        bands={bands}
                        color={echo.color}
                        reach={echo.reach}
                        turn={echo.turn}
                        maxSwell={maxSwell}
                    />
                ))}
                <RingLayer
                    width={width}
                    height={height}
                    level={level}
                    bands={bands}
                    color={RING_COLOR}
                    reach={1}
                    turn={0}
                    maxSwell={maxSwell}
                />
            </Svg>
        </View>
    );
}
