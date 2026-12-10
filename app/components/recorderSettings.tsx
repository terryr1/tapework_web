import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeAudioInterfaceModule, RecordingInput } from '@/modules/native-audio-interface';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import MaterialSwitch from './materialSwitch';
import { MaterialSymbol } from './materialSymbols';
import { MetronomeControls } from './metronome';
import { BoldText, Text } from './text';
import { useTutorialTarget } from './tutorial';

/**
 * The recorder's settings, behind a button in its header: which mic to
 * record with, background noise reduction, and the metronome.
 *
 * Mic and noise reduction are remembered between sessions, like the
 * metronome. Noise reduction is on by default; every take is kept both as
 * recorded and cleaned up, so switching it shows straight away what the
 * take sounds like either way, before saving.
 */

const STORAGE_MIC = 'recorder.mic';
const STORAGE_DENOISE = 'recorder.denoise';
// A plugged-in mic if there is one, else the iPhone's
export const AUTO_MIC = 'auto';

export function useRecorderSettings() {
    const [micId, setMicIdState] = useState(AUTO_MIC);
    const [denoise, setDenoiseState] = useState(true);
    // Mic and noise settings read from storage (so the first take uses them)
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        AsyncStorage.multiGet([STORAGE_MIC, STORAGE_DENOISE]).then(([[, mic], [, dn]]) => {
            if (mic) setMicIdState(mic);
            if (dn) setDenoiseState(dn === '1');
        }).catch(() => { }).finally(() => setLoaded(true));
    }, []);

    const setMicId = (id: string) => {
        setMicIdState(id);
        AsyncStorage.setItem(STORAGE_MIC, id).catch(() => { });
    };
    const setDenoise = (on: boolean) => {
        setDenoiseState(on);
        AsyncStorage.setItem(STORAGE_DENOISE, on ? '1' : '0').catch(() => { });
    };
    return { micId, setMicId, denoise, setDenoise, loaded };
}

type Props = {
    micId: string;
    onChangeMic: (id: string) => void;
    denoise: boolean;
    onChangeDenoise: (on: boolean) => void;
    metronome: { on: boolean; bpm: number; setOn: (on: boolean) => void; setBpm: (bpm: number) => void };
    disabled?: boolean;
};

const kindLabel = (input: RecordingInput) =>
    input.kind === 'bluetooth' ? 'Phone-call quality, and your headphones sound like a call while you record' : undefined;

export function RecorderSettingsButton({ micId, onChangeMic, denoise, onChangeDenoise, metronome, disabled }: Props) {
    const target = useTutorialTarget('settings');
    const [open, setOpen] = useState(false);
    const [top, setTop] = useState(0);
    const [inputs, setInputs] = useState<RecordingInput[]>([]);

    const openPanel = () => {
        target.current?.measureInWindow((_x, y, _w, height) => {
            setTop(y + height + 10);
            setOpen(true);
        });
        NativeAudioInterfaceModule.getInputs?.().then(setInputs).catch(() => setInputs([]));
    };

    const active = inputs.find((i) => i.active);
    const autoName = active && micId === AUTO_MIC ? `Automatic (${active.name})` : 'Automatic';
    const rows: { id: string; name: string; note?: string }[] = [
        { id: AUTO_MIC, name: autoName, note: 'A plugged-in mic if there is one, otherwise the iPhone' },
        ...inputs.map((i) => ({ id: i.id, name: i.name, note: kindLabel(i) })),
    ];

    return (
        <>
            <Pressable
                ref={target}
                onPress={openPanel}
                disabled={disabled}
                hitSlop={8}
                accessibilityLabel="Recording settings"
                style={[styles.pill, disabled && { opacity: 0.35 }]}
            >
                <MaterialSymbol name="tune" size={20} color="#fff" />
                {metronome.on && <BoldText style={styles.pillText}>{metronome.bpm}</BoldText>}
            </Pressable>

            <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
                <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
                <View style={[styles.panel, { top }]}>
                    <ScrollView bounces={false} contentContainerStyle={{ padding: 16 }}>
                        <Text style={styles.sectionLabel}>MICROPHONE</Text>
                        {rows.map((row) => {
                            const selected = row.id === micId;
                            return (
                                <Pressable
                                    key={row.id}
                                    onPress={() => onChangeMic(row.id)}
                                    style={({ pressed }) => [styles.micRow, pressed && styles.micRowPressed]}
                                >
                                    <View style={{ flex: 1 }}>
                                        <BoldText style={[styles.micName, selected && styles.micNameSelected]} numberOfLines={1}>{row.name}</BoldText>
                                        {row.note && <Text style={styles.micNote}>{row.note}</Text>}
                                    </View>
                                    {selected && <MaterialSymbol name="check" size={20} color="#FF2400" />}
                                </Pressable>
                            );
                        })}

                        <View style={styles.divider} />
                        <View style={styles.row}>
                            <BoldText style={styles.title}>Reduce background noise</BoldText>
                            <MaterialSwitch value={denoise} onValueChange={onChangeDenoise} accessibilityLabel="Reduce background noise" />
                        </View>
                        <Text style={styles.hint}>Turns down steady sounds like fans, hum and hiss. Switch it after a take to hear the difference before you save.</Text>

                        <View style={styles.divider} />
                        <MetronomeControls on={metronome.on} bpm={metronome.bpm} onChangeOn={metronome.setOn} onChangeBpm={metronome.setBpm} />
                    </ScrollView>
                </View>
            </Modal>
        </>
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
    pillText: {
        color: '#fff',
        fontSize: 15,
    },
    panel: {
        position: 'absolute',
        alignSelf: 'center',
        width: 290,
        maxHeight: '75%',
        backgroundColor: 'rgb(28,28,28)',
        borderRadius: 16,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.5,
        shadowRadius: 20,
        elevation: 12,
    },
    sectionLabel: {
        color: 'rgba(255,255,255,0.5)',
        fontSize: 12,
        letterSpacing: 1,
        marginBottom: 6,
    },
    micRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 9,
        paddingHorizontal: 8,
        marginHorizontal: -8,
        borderRadius: 8,
    },
    micRowPressed: {
        backgroundColor: 'rgba(255,255,255,0.08)',
    },
    micName: {
        color: 'rgba(255,255,255,0.85)',
        fontSize: 15,
    },
    micNameSelected: {
        color: '#fff',
    },
    micNote: {
        color: 'rgba(255,255,255,0.45)',
        fontSize: 12,
        marginTop: 2,
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: 'rgba(255,255,255,0.15)',
        marginVertical: 14,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
    },
    title: {
        color: '#fff',
        fontSize: 17,
        fontFamily: 'Quicksand_600SemiBold',
        flexShrink: 1,
    },
    hint: {
        color: 'rgba(255,255,255,0.5)',
        fontSize: 12,
        lineHeight: 17,
        marginTop: 8,
    },
});
