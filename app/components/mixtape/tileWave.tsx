import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import Animated, { Easing, SharedValue, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { getLoadedSongKey } from '../../api/mediaCache';
import { useGlobalAudioPlayer } from '../AudioPlayerContext';
import { ClipDetails } from './mixtape';

/**
 * A wave along the bottom of each album-art tile that moves with that
 * tile's own layer: the audio engine measures every layer separately
 * before mixing them (getTrackLevels).
 *
 * Cost: one reading of all layers about 60 times a second, only while
 * music plays, the screen is in view and the app is open. Each tile's wave
 * is redrawn on the UI thread. Builds without getTrackLevels show still
 * tiles.
 */

// The most tiles the art shows (mixtapeArt's 9-tile layout)
const MAX_TILES = 9;
const POLL_MS = 16;
// Same feel as the old tab-bar wave (tabWave.tsx): each layer is measured
// against its own recent peak, and jumps above its recent average pop up
const RANGE_DB = 30;
const PEAK_FALL_DB_PER_SEC = 6;
const MIN_PEAK_DB = -50;
const AVERAGE_SECONDS = 0.4;
const STEADY_SHARE = 0.45;
const BEAT_BOOST = 1.3;
const RISE_MS = 20;
const FALL_MS = 200;
const LATENCY_CHECK_MS = 2000;
const MAX_LATENCY_MS = 400;
// The wave: white, see-through, up to this share of the tile's height
export const TILE_WAVE_COLOR = 'rgba(255,255,255,0.35)';
const MAX_HEIGHT_SHARE = 0.22;
const CRESTS = 2; // full sine waves across a tile
const POINTS = 32; // points along the wave (more = smoother)
// How fast the wave drifts sideways while playing, in crests per second
const DRIFT_PER_SEC = 0.35;

type Memory = { peakDb: number[]; average: number[] };

/** Raw engine envelope -> 0..1 for one layer, using its remembered peak/average */
const toLevel = (raw: number, memory: Memory, i: number, dt: number) => {
    const averageK = 1 - Math.exp(-dt / AVERAGE_SECONDS);
    const db = 20 * Math.log10(Math.max(raw, 1e-6));
    const peak = Math.max(db, memory.peakDb[i] - PEAK_FALL_DB_PER_SEC * dt, MIN_PEAK_DB);
    memory.peakDb[i] = peak;
    const level = Math.min(1, Math.max(0, (db - (peak - RANGE_DB)) / RANGE_DB));
    const average = memory.average[i] + (level - memory.average[i]) * averageK;
    memory.average[i] = average;
    return Math.min(1, STEADY_SHARE * level + BEAT_BOOST * Math.max(0, level - average));
};

/**
 * One animated level (0..1) per tile, plus a shared phase that drifts the
 * waves sideways while playing. Tiles without their own audio (or a song
 * that isn't the one loaded in the player) stay flat.
 */
export function useTileLevels(clips: ClipDetails[], enabled: boolean): { levels: SharedValue<number>[]; phase: SharedValue<number> } {
    const player = useGlobalAudioPlayer();
    const isFocused = useIsFocused();
    // Fixed count, so hooks run in the same order every render
    const levels = Array.from({ length: MAX_TILES }, () => useSharedValue(0));
    const phase = useSharedValue(0);

    // Which engine track each tile plays: the player loads only clips with
    // audio, in this order (see the player controls' loadSong)
    const songKey = clips.map((clip) => clip.streamUri).join(',');
    const trackOfTile = (() => {
        let track = 0;
        return clips.map((clip) => (clip.streamUri ? track++ : -1));
    })();

    useEffect(() => {
        const flatten = () => levels.forEach((level) => {
            level.value = withTiming(0, { duration: 250, easing: Easing.linear });
        });
        const getTrackLevels = NativeAudioInterfaceModule.getTrackLevels;
        if (!enabled) return;
        if (!player.isPlaying || !isFocused || !getTrackLevels) {
            flatten();
            return;
        }

        const memory: Memory = {
            peakDb: new Array(MAX_TILES).fill(MIN_PEAK_DB),
            average: new Array(MAX_TILES).fill(0),
        };
        const lastTarget = new Array(MAX_TILES).fill(0);
        // Readings wait out the output latency (Bluetooth), so the waves
        // move with what you hear
        const getOutputLatency = NativeAudioInterfaceModule.getOutputLatency;
        let latencyMs = 0;
        let latencyCheckedAt = 0;
        const queue: { at: number; values: number[] }[] = [];
        let lastRead = Date.now();
        let timer: ReturnType<typeof setInterval> | null = null;

        const tick = () => {
            try {
                const now = Date.now();
                const dt = Math.min((now - lastRead) / 1000, 0.25);
                lastRead = now;
                phase.value = (phase.value + dt * DRIFT_PER_SEC) % 1;
                if (getOutputLatency && now - latencyCheckedAt > LATENCY_CHECK_MS) {
                    latencyCheckedAt = now;
                    latencyMs = Math.min(Math.max((getOutputLatency() ?? 0) * 1000, 0), MAX_LATENCY_MS);
                }
                // Another screen's song is in the player: nothing to follow here
                const raw = getLoadedSongKey() === songKey ? (getTrackLevels() ?? []) : [];
                const values = trackOfTile.slice(0, MAX_TILES).map((track, tile) =>
                    track >= 0 && track < raw.length ? toLevel(raw[track], memory, tile, dt) : 0);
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
    }, [enabled, player.isPlaying, isFocused, songKey]);

    return { levels, phase };
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** The wave for one tile, filling up from its bottom edge */
export function TileWave({ width, height, level, phase }: {
    width: number;
    height: number;
    level: SharedValue<number>;
    phase: SharedValue<number>;
}) {
    const maxHeight = height * MAX_HEIGHT_SHARE;
    const animatedProps = useAnimatedProps(() => {
        const amplitude = level.value * maxHeight;
        let d = `M0 ${height.toFixed(1)}`;
        for (let i = 0; i <= POINTS; i++) {
            const x = (i / POINTS) * width;
            // 0..1 sine, shifted by the drift
            const wave = (Math.sin(((i / POINTS) * CRESTS + phase.value) * 2 * Math.PI) + 1) / 2;
            // Crest rises from a base that also lifts with the level
            const y = height - amplitude * (0.35 + 0.65 * wave);
            d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
        }
        return { d: `${d} L${width.toFixed(1)} ${height.toFixed(1)} Z` };
    });

    return (
        <Svg
            width={width}
            height={height}
            style={{ position: 'absolute', left: 0, top: 0 }}
            pointerEvents="none"
        >
            <AnimatedPath animatedProps={animatedProps} fill={TILE_WAVE_COLOR} />
        </Svg>
    );
}
