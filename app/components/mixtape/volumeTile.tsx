import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { BoldText } from '../text';
import { ClipDetails } from './mixtape';

/**
 * One album-art tile's touch handling.
 *
 * Everywhere: tap turns the layer on or off.
 * In the recorder (`volumeMode`): press and hold, then move your finger up
 * or down to set the layer's volume (0-100%, never louder than full). The
 * tile's dim mask fills down from the top as the volume drops, so the clear
 * part is how much is left; 0% looks (and saves) like a turned-off tile.
 */

// Finger travel for the whole 0-100% range, the same on every tile size
const DRAG_RANGE = 150;
// Snap to 100% / 0% within this much, with a haptic tick
const SNAP = 0.03;
const HOLD_MS = 250;
// The mask: the same dark tile background that shows through a turned-off
// tile (its art at 25%), so 0% looks exactly like off
const MASK_COLOR = 'rgba(26,26,26,0.75)';

type Props = {
    clip: ClipDetails;
    onToggle: () => void;
    volumeMode?: boolean;
    // While dragging (live audio) and when you let go (saved on the tile)
    onVolumePreview?: (volume: number) => void;
    onVolumeCommit?: (enabled: boolean, volume: number) => void;
    children: React.ReactNode;
};

export default function VolumeTile({ clip, onToggle, volumeMode, onVolumePreview, onVolumeCommit, children }: Props) {
    if (!volumeMode) {
        return <TouchableOpacity onPress={onToggle}>{children}</TouchableOpacity>;
    }
    return (
        <VolumeGesture clip={clip} onToggle={onToggle} onVolumePreview={onVolumePreview} onVolumeCommit={onVolumeCommit}>
            {children}
        </VolumeGesture>
    );
}

function VolumeGesture({ clip, onToggle, onVolumePreview, onVolumeCommit, children }: Props) {
    const effective = clip.enabled ? Math.min(Math.max(clip.volume ?? 1, 0), 1) : 0;
    const volume = useSharedValue(effective);
    const start = useSharedValue(effective);
    const dragging = useSharedValue(false);
    const [label, setLabel] = useState<number | null>(null);
    // The volume before this drag, to come back to after dragging to 0 then
    // turning the tile on again
    const before = useRef(clip.volume ?? 1);

    // Follow the tile's saved state when not dragging
    useEffect(() => {
        if (!dragging.value) volume.value = effective;
    }, [effective]);

    const begin = () => {
        before.current = clip.volume ?? 1;
        setLabel(Math.round(start.value * 100));
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
    };
    const move = (v: number) => {
        setLabel(Math.round(v * 100));
        onVolumePreview?.(v);
    };
    const tick = () => Haptics.selectionAsync().catch(() => { });
    const end = (v: number) => {
        setLabel(null);
        if (v <= 0) {
            // 0% is off; turning it on again brings back the earlier volume
            onVolumeCommit?.(false, before.current > 0 ? before.current : 1);
        } else {
            onVolumeCommit?.(true, v);
        }
    };

    const hold = Gesture.Pan()
        .activateAfterLongPress(HOLD_MS)
        .onStart(() => {
            dragging.value = true;
            start.value = volume.value;
            runOnJS(begin)();
        })
        .onUpdate((e) => {
            let v = start.value - e.translationY / DRAG_RANGE;
            v = Math.min(Math.max(v, 0), 1);
            if (v > 1 - SNAP) v = 1;
            if (v < SNAP) v = 0;
            const wasEdge = volume.value === 1 || volume.value === 0;
            const isEdge = v === 1 || v === 0;
            if (isEdge && !wasEdge) runOnJS(tick)();
            volume.value = v;
            runOnJS(move)(v);
        })
        .onEnd(() => {
            runOnJS(end)(volume.value);
        })
        .onFinalize(() => {
            dragging.value = false;
        });
    const tap = Gesture.Tap().onEnd((_e, success) => {
        if (success) runOnJS(onToggle)();
    });

    const maskStyle = useAnimatedStyle(() => ({
        height: `${(1 - volume.value) * 100}%`,
    }));

    return (
        <GestureDetector gesture={Gesture.Exclusive(hold, tap)}>
            <View>
                {children}
                <Animated.View pointerEvents="none" style={[styles.mask, maskStyle]} />
                {label !== null && (
                    <View pointerEvents="none" style={styles.labelWrap}>
                        <BoldText style={styles.label}>{label}%</BoldText>
                    </View>
                )}
            </View>
        </GestureDetector>
    );
}

const styles = StyleSheet.create({
    mask: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        backgroundColor: MASK_COLOR,
    },
    labelWrap: {
        ...StyleSheet.absoluteFillObject,
        alignItems: 'center',
        justifyContent: 'center',
    },
    label: {
        color: '#fff',
        fontSize: 18,
        textShadowColor: 'rgba(0,0,0,0.6)',
        textShadowRadius: 6,
    },
});
