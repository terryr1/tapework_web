import AsyncStorage from '@react-native-async-storage/async-storage';
import { AudioPlayer, createAudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import MaterialSwitch from './materialSwitch';
import { MaterialSymbol } from './materialSymbols';
import { BoldText, Text } from './text';

/**
 * The recorder's metronome: a click on every beat (beat 1 of each bar of 4
 * is higher), at a BPM you set. It clicks only while recording: it counts
 * in during the 3-2-1 countdown and carries on through the take. It is
 * never part of the saved tape. Wear headphones so the mic doesn't pick it up.
 *
 * The clicks are a generated WAV file (one per BPM, cached) played on its
 * own expo-audio player, so it doesn't touch the tape's tracks. The file is
 * a whole number of bars a bit over 5 minutes long (the longest take), so
 * the beat never stumbles during a take.
 */

export const MIN_BPM = 40;
export const MAX_BPM = 240;
const DEFAULT_BPM = 120;
const BEATS_PER_BAR = 4;
const SAMPLE_RATE = 22050;
// Longer than the longest take (5 minutes) plus its countdown, so it never
// loops during a take. About 13 MB per BPM, made once and cached.
const FILE_SECONDS = 5 * 60 + 6;
const CLICK_SECONDS = 0.03;
const STORAGE_BPM = 'metronome.bpm';
const STORAGE_ON = 'metronome.on';

const clampBpm = (bpm: number) => Math.min(Math.max(Math.round(bpm), MIN_BPM), MAX_BPM);

/** 16-bit mono WAV of `bpm` clicks, a whole number of beats long */
function clickWav(bpm: number): Uint8Array {
    const beatFrames = (60 / bpm) * SAMPLE_RATE;
    // Whole bars, so if it ever does loop, beat 1 stays beat 1
    const beats = Math.ceil((FILE_SECONDS * SAMPLE_RATE) / beatFrames / BEATS_PER_BAR) * BEATS_PER_BAR;
    const frames = Math.round(beats * beatFrames);
    const clickFrames = Math.round(CLICK_SECONDS * SAMPLE_RATE);

    const bytes = new Uint8Array(44 + frames * 2);
    const view = new DataView(bytes.buffer);
    const text = (offset: number, s: string) => {
        for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    };
    text(0, 'RIFF');
    view.setUint32(4, 36 + frames * 2, true);
    text(8, 'WAVE');
    text(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    text(36, 'data');
    view.setUint32(40, frames * 2, true);

    // Silence everywhere except a short, quickly fading tone on each beat
    for (let b = 0; b < beats; b++) {
        const accent = b % BEATS_PER_BAR === 0;
        const freq = accent ? 2000 : 1400;
        const amp = accent ? 0.8 : 0.55;
        const start = Math.round(b * beatFrames);
        for (let n = 0; n < clickFrames && start + n < frames; n++) {
            const t = n / SAMPLE_RATE;
            const env = Math.exp(-t / 0.007) * Math.min(1, n / 20);
            const v = Math.sin(2 * Math.PI * freq * t) * env * amp;
            view.setInt16(44 + (start + n) * 2, Math.round(v * 32767), true);
        }
    }
    return bytes;
}

/** The click file for this BPM, made the first time it's needed */
function clickFile(bpm: number): string {
    // v2: long enough for 5-minute takes (v1 files were 66 s)
    const file = new File(Paths.cache, `metronome-v2-${bpm}.wav`);
    if (!file.exists) {
        file.create();
        file.write(clickWav(bpm));
    }
    return file.uri;
}

/** The metronome's settings, remembered between sessions */
export function useMetronomeSettings() {
    const [on, setOnState] = useState(false);
    const [bpm, setBpmState] = useState(DEFAULT_BPM);

    useEffect(() => {
        AsyncStorage.multiGet([STORAGE_ON, STORAGE_BPM]).then(([[, savedOn], [, savedBpm]]) => {
            if (savedOn) setOnState(savedOn === '1');
            if (savedBpm && !isNaN(Number(savedBpm))) setBpmState(clampBpm(Number(savedBpm)));
        }).catch(() => { });
    }, []);

    const setOn = (value: boolean) => {
        setOnState(value);
        AsyncStorage.setItem(STORAGE_ON, value ? '1' : '0').catch(() => { });
    };
    const setBpm = (value: number) => {
        const v = clampBpm(value);
        setBpmState(v);
        AsyncStorage.setItem(STORAGE_BPM, String(v)).catch(() => { });
    };
    return { on, setOn, bpm, setBpm };
}

/**
 * Clicks while `active`, at `bpm`. Starting (or changing the BPM) starts on
 * beat 1, or on `start.beat` (0 = the accented beat 1 of a bar). Changing
 * `start.key` restarts it there, so a record count-in can land its last
 * click right before a downbeat. Stops and frees its player when the screen
 * closes.
 *
 * Returns `time()`: seconds into the click track while it's playing (beat n
 * is at n * 60 / bpm), or null while it isn't (yet).
 */
export function useMetronomeClicks(active: boolean, bpm: number, start: { beat: number; key: number } = { beat: 0, key: 0 }) {
    const playerRef = useRef<AudioPlayer | null>(null);
    const loadedBpm = useRef(0);
    const wasActive = useRef(false);
    // Where it was started from, so time() only reports once it's playing
    const startedAt = useRef<number | null>(null);
    const startRef = useRef(start);
    startRef.current = start;

    useEffect(() => () => {
        playerRef.current?.remove();
        playerRef.current = null;
    }, []);

    useEffect(() => {
        if (!active) {
            wasActive.current = false;
            startedAt.current = null;
            playerRef.current?.pause();
            return;
        }
        // Starting clicks at once; a BPM change while clicking waits for the
        // +/- presses to settle, so it doesn't restart on every step
        const delay = wasActive.current && loadedBpm.current !== bpm ? 300 : 0;
        startedAt.current = null;
        wasActive.current = true;
        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                const uri = clickFile(bpm);
                if (cancelled) return;
                let player = playerRef.current;
                if (!player) {
                    // Keep the audio session on when it pauses, or iOS would
                    // switch off the session the tape itself plays through
                    player = createAudioPlayer({ uri }, { keepAudioSessionActive: true });
                    playerRef.current = player;
                } else if (loadedBpm.current !== bpm) {
                    player.replace({ uri });
                }
                loadedBpm.current = bpm;
                player.loop = true;
                const from = (startRef.current.beat * 60) / bpm;
                await player.seekTo(from);
                if (cancelled) return;
                player.play();
                startedAt.current = from;
            } catch (e) {
                console.warn('Metronome failed to start', e);
            }
        }, delay);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [active, bpm, start.key]);

    const time = () => {
        const player = playerRef.current;
        if (!player || startedAt.current === null || !player.playing) return null;
        const t = player.currentTime;
        // Until it has moved past where it was sent, it hasn't really started
        // (the first click can lag the play call)
        return t > startedAt.current ? t : null;
    };
    return { time };
}

type ControlsProps = {
    on: boolean;
    bpm: number;
    onChangeOn: (on: boolean) => void;
    onChangeBpm: (bpm: number) => void;
};

/** The metronome's section of the recorder settings: on/off and BPM */
export function MetronomeControls({ on, bpm, onChangeOn, onChangeBpm }: ControlsProps) {
    return (
        <View>
            <View style={styles.row}>
                <BoldText style={styles.panelTitle}>Metronome</BoldText>
                <MaterialSwitch value={on} onValueChange={onChangeOn} accessibilityLabel="Metronome" />
            </View>
            <View style={[styles.bpmRow, !on && { opacity: 0.5 }]}>
                <Stepper symbol="remove" onStep={() => onChangeBpm(bpm - 1)} bpm={bpm} label="Slower" />
                <View style={styles.bpmValue}>
                    <BoldText style={styles.bpmNumber}>{bpm}</BoldText>
                    <Text style={styles.bpmUnit}>BPM</Text>
                </View>
                <Stepper symbol="add" onStep={() => onChangeBpm(bpm + 1)} bpm={bpm} label="Faster" />
            </View>
            <Text style={styles.hint}>Counts you in and clicks while you record. Wear headphones so it isn't recorded.</Text>
        </View>
    );
}

/** A -/+ button. Tap for one step; hold to keep stepping, faster and faster. */
function Stepper({ symbol, onStep, bpm, label }: { symbol: 'add' | 'remove'; onStep: () => void; bpm: number; label: string }) {
    // The latest step function, since each step changes the BPM it adds to
    const stepRef = useRef(onStep);
    stepRef.current = onStep;
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const stop = () => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
    };
    const repeat = (interval: number) => {
        timer.current = setTimeout(() => {
            stepRef.current();
            repeat(Math.max(interval * 0.85, 40));
        }, interval);
    };
    useEffect(() => stop, []);

    const atLimit = symbol === 'add' ? bpm >= MAX_BPM : bpm <= MIN_BPM;
    useEffect(() => {
        if (atLimit) stop();
    }, [atLimit]);

    return (
        <Pressable
            onPressIn={() => {
                Haptics.selectionAsync().catch(() => { });
                stepRef.current();
                timer.current = setTimeout(() => repeat(120), 400);
            }}
            onPressOut={stop}
            disabled={atLimit}
            hitSlop={8}
            accessibilityLabel={label}
            style={({ pressed }) => [styles.stepper, pressed && styles.stepperPressed, atLimit && { opacity: 0.3 }]}
        >
            <MaterialSymbol name={symbol} size={26} color="#fff" />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 10,
        height: 30,
        borderRadius: 15,
    },
    pillOn: {
        backgroundColor: 'rgba(255,255,255,0.14)',
    },
    pillText: {
        color: '#fff',
        fontSize: 15,
    },
    pillTextOff: {
        color: 'rgba(255,255,255,0.6)',
    },
    panel: {
        position: 'absolute',
        alignSelf: 'center',
        width: 260,
        backgroundColor: 'rgb(28,28,28)',
        borderRadius: 16,
        padding: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.5,
        shadowRadius: 20,
        elevation: 12,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    panelTitle: {
        color: '#fff',
        fontSize: 17,
        fontFamily: 'Quicksand_600SemiBold',
    },
    bpmRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 18,
    },
    bpmValue: {
        alignItems: 'center',
    },
    bpmNumber: {
        color: '#fff',
        fontSize: 36,
        fontFamily: 'Quicksand_600SemiBold',
        fontVariant: ['tabular-nums'],
    },
    bpmUnit: {
        color: 'rgba(255,255,255,0.5)',
        fontSize: 12,
        letterSpacing: 1,
    },
    stepper: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: 'rgba(255,255,255,0.1)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    stepperPressed: {
        backgroundColor: 'rgba(255,255,255,0.2)',
    },
    hint: {
        color: 'rgba(255,255,255,0.5)',
        fontSize: 12,
        lineHeight: 17,
        marginTop: 16,
    },
});
