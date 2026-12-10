import React, { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { BoldText } from './text';

type Props = {
    modalVisible: boolean;
    updateModalVisible: Function;
    onComplete: Function;
    // Metronome on: count on its clicks. `beat` is seconds per beat, and
    // `metronomeTime()` the click track's position (null until it plays).
    // The count shows 3, 2, 1 on the clicks after `startBeat`, and the take
    // starts on the next one (a downbeat).
    beat?: number;
    startBeat?: number;
    metronomeTime?: () => number | null;
};

const recorderColor = '#FF2400';
const COUNT = 3;
// If the metronome hasn't started clicking by then, count on a timer instead
const METRONOME_WAIT_MS = 1500;

const RecordCountdownModal = (props: Props) => {
    const [count, setCount] = useState(COUNT);
    const done = useRef(false);

    useEffect(() => {
        if (!props.modalVisible) return;
        done.current = false;
        setCount(COUNT);
        const finish = () => {
            if (done.current) return;
            done.current = true;
            props.onComplete?.();
            props.updateModalVisible(false);
        };

        // Without a metronome: one number a second
        let timer: ReturnType<typeof setTimeout> | null = null;
        const countOnTimer = (stepMs: number) => {
            let n = COUNT;
            const tick = () => {
                n -= 1;
                if (n <= 0) return finish();
                setCount(n);
                timer = setTimeout(tick, stepMs);
            };
            timer = setTimeout(tick, stepMs);
        };

        const beat = props.beat;
        const time = props.metronomeTime;
        if (!beat || !time) {
            countOnTimer(1000);
            return () => { if (timer) clearTimeout(timer); };
        }

        // With the metronome: follow its clock, frame by frame, so each
        // number changes on a click and the take starts on the downbeat
        const firstClick = (props.startBeat ?? 0) * beat;
        const openedAt = Date.now();
        let frame = 0;
        const follow = () => {
            const t = time();
            if (t === null) {
                // Not clicking yet
                if (Date.now() - openedAt > METRONOME_WAIT_MS) return countOnTimer(beat * 1000);
            } else {
                const beatsIn = Math.floor((t - firstClick) / beat + 0.001);
                if (beatsIn >= COUNT) return finish();
                setCount(COUNT - Math.max(beatsIn, 0));
            }
            frame = requestAnimationFrame(follow);
        };
        frame = requestAnimationFrame(follow);
        return () => {
            cancelAnimationFrame(frame);
            if (timer) clearTimeout(timer);
        };
    }, [props.modalVisible]);

    return (
        <Modal
            animationType="slide"
            transparent={true}
            visible={props.modalVisible}
            onRequestClose={() => props.updateModalVisible(false)}>
            <View style={styles.centeredView}>
                <View style={styles.modalView}>
                    <BoldText style={styles.textStyle}>{count}</BoldText>
                </View>
            </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    centeredView: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalView: {
        margin: 20,
        backgroundColor: recorderColor,
        borderRadius: 20,
        padding: 15,
        alignItems: 'center',
        shadowColor: '#000',
        shadowOffset: {
            width: 0,
            height: 2,
        },
        shadowOpacity: 0.25,
        shadowRadius: 4,
        elevation: 5,
    },
    textStyle: {
        color: 'white',
        fontWeight: 'bold',
        textAlign: 'center',
        fontSize: 32
    },
});

export default RecordCountdownModal;
