import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { iconSize } from '../constants';
import { MaterialSymbol } from './materialSymbols';
import { useTutorialTarget } from './tutorial';

const recorderColor = '#FF2400';

// Record button proportions, after the iPhone camera shutter:
// outer ring, thin white rim, a dark gap, then the red dot.
// Small: the usual spot on the left. Large: in the play button's spot, at
// the play button's visible size (its circle is ~85% of the 72pt glyph).
const RECORD_SIZES = {
    small: { ring: Math.round(iconSize.record * 0.9), rim: 3, gap: 3 },
    large: { ring: Math.round(iconSize.play * 0.85), rim: 4, gap: 4 },
};
const secondaryColor = 'rgba(255,255,255,0.85)';
// Recorder's small play/pause beside the large record button: just the
// triangle / bars, no circle, at the same size as the other side buttons
const SMALL_PLAY_SIZE = iconSize.control;

/** Camera-shutter record button. While recording, the red dot becomes a
 *  rounded red square, like the iPhone camera's stop button. */
function RecordShutter({ size, isRecording }: { size: 'small' | 'large'; isRecording: boolean }) {
    const { ring, rim, gap } = RECORD_SIZES[size];
    const dot = ring - 2 * (rim + gap);
    return (
        <View
            style={[
                styles.recordRing,
                { width: ring, height: ring, borderRadius: ring / 2, borderWidth: rim },
            ]}
        >
            <View
                style={
                    isRecording
                        ? { width: Math.round(dot * 0.6), height: Math.round(dot * 0.6), borderRadius: size === 'large' ? 6 : 4, backgroundColor: recorderColor }
                        : { width: dot, height: dot, borderRadius: dot / 2, backgroundColor: recorderColor }
                }
            />
        </View>
    );
}
const primaryColor = '#fff';

type Props = {
    isPlaying: boolean;
    isRecording: boolean;
    onRecord: () => void;
    onPrev: () => void;
    onPlayPause: () => void;
    onNext: () => void;
    onAdd: () => void; // the like (heart) button
    liked?: boolean; // whether the current song is liked
    style?: StyleProp<ViewStyle>;
    // Hide individual buttons (all shown by default). Hidden buttons keep
    // their space, so the others never move.
    show?: { prev?: boolean; playPause?: boolean; next?: boolean; add?: boolean };
    // Recorder: a loop button left of the record button (shown when given)
    loop?: boolean;
    onLoopToggle?: () => void;
};

// Keeps a hidden button's space but makes it invisible (each hidden button is
// also `disabled`, so it can't be tapped)
const hiddenSlot = (visible: boolean | undefined) =>
    visible === false ? { opacity: 0 } : undefined;

/**
 * Record / prev / play / next / add row shared by every player screen.
 * Each side button sits in an equal 48pt slot so spacing reads as even
 * regardless of glyph shape, and all icons are filled glyphs at one scale.
 */
export default function TransportControls(props: Props) {
    // Likes aren't saved anywhere yet. Until a screen passes `liked`, the
    // heart toggles locally so it can be tried out (it resets on reload).
    const [previewLiked, setPreviewLiked] = useState(false);
    const liked = props.liked ?? previewLiked;
    // What the first-time tips point at
    const recordTarget = useTutorialTarget('record');
    const likeTarget = useTutorialTarget('like');

    // Recorder layout: prev, next and add are all hidden
    const recorderLayout =
        props.show?.prev === false &&
        props.show?.next === false &&
        props.show?.add === false;

    if (recorderLayout) {
        // Recorder: the large record button always in the middle; a small
        // play/pause in next's spot once there's something to play. The
        // other spots stay empty but keep their space, so nothing moves.
        const showPlay = props.show?.playPause !== false;
        return (
            <View style={[styles.row, props.style]}>
                <View style={styles.slot} />
                {/* Loop: mirrors play/pause on the other side. Red when on. */}
                {props.onLoopToggle ? (
                    <TouchableOpacity
                        style={styles.slot}
                        onPress={props.onLoopToggle}
                        hitSlop={8}
                        accessibilityRole="switch"
                        accessibilityLabel="Loop"
                        accessibilityState={{ checked: !!props.loop }}
                    >
                        <MaterialSymbol
                            name="repeat"
                            scaleWithText
                            size={iconSize.control}
                            color={props.loop ? recorderColor : secondaryColor}
                        />
                    </TouchableOpacity>
                ) : (
                    <View style={styles.slot} />
                )}
                <TouchableOpacity ref={recordTarget} style={[styles.playSlot, styles.floating]} onPress={props.onRecord}>
                    <RecordShutter size="large" isRecording={props.isRecording} />
                </TouchableOpacity>
                <TouchableOpacity
                    style={[styles.slot, hiddenSlot(showPlay)]}
                    disabled={!showPlay}
                    onPress={props.onPlayPause}
                    hitSlop={8}
                >
                    <Ionicons
                        name={props.isPlaying ? 'pause' : 'play'}
                        size={SMALL_PLAY_SIZE}
                        color={primaryColor}
                    />
                </TouchableOpacity>
                <View style={styles.slot} />
            </View>
        );
    }

    return (
        <View style={[styles.row, props.style]}>
            <TouchableOpacity ref={recordTarget} style={[styles.slot, styles.floating]} onPress={props.onRecord} hitSlop={8}>
                <RecordShutter size="small" isRecording={props.isRecording} />
            </TouchableOpacity>

            <TouchableOpacity
                style={[styles.slot, hiddenSlot(props.show?.prev)]}
                disabled={props.show?.prev === false}
                onPress={props.onPrev}
                hitSlop={8}
            >
                <Ionicons name="play-skip-back" size={iconSize.control} color={secondaryColor} />
            </TouchableOpacity>

            <TouchableOpacity
                style={[styles.playSlot, hiddenSlot(props.show?.playPause)]}
                disabled={props.show?.playPause === false}
                onPress={props.onPlayPause}
            >
                <Ionicons
                    name={props.isPlaying ? 'pause-circle' : 'play-circle'}
                    size={iconSize.play}
                    color={primaryColor}
                />
            </TouchableOpacity>

            <TouchableOpacity
                style={[styles.slot, hiddenSlot(props.show?.next)]}
                disabled={props.show?.next === false}
                onPress={props.onNext}
                hitSlop={8}
            >
                <Ionicons name="play-skip-forward" size={iconSize.control} color={secondaryColor} />
            </TouchableOpacity>

            {/* Like: outline heart, filled white once liked */}
            <TouchableOpacity
                ref={likeTarget}
                style={[styles.slot, hiddenSlot(props.show?.add)]}
                disabled={props.show?.add === false}
                onPress={() => {
                    if (props.liked === undefined) setPreviewLiked((v) => !v);
                    props.onAdd();
                }}
                hitSlop={8}
            >
                {/* Material Symbols heart, like the header and tab icons */}
                <MaterialSymbol
                    name="favorite"
                    filled={liked}
                    // Same size as the old font heart and the skip icons
                    scaleWithText
                    size={iconSize.control}
                    color={liked ? primaryColor : secondaryColor}
                />
            </TouchableOpacity>
        </View>
    );
}

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        width: '85%',
        alignSelf: 'center',
    },
    slot: {
        width: 48,
        height: 48,
        alignItems: 'center',
        justifyContent: 'center',
    },
    // Floating shadow under the record button, scaled down from the menu's.
    // The slot has no background, so iOS shades the shape of the red dot itself.
    floating: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.45,
        shadowRadius: 10,
        elevation: 8,
    },
    // White ring with a see-through gap inside it (the dark background shows
    // between the ring and the dot)
    // Sizes come from RECORD_SIZES in RecordShutter
    recordRing: {
        // Same see-through white as the progress bar's track
        borderColor: 'rgba(255,255,255,0.4)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    playSlot: {
        width: iconSize.play + 8,
        height: iconSize.play + 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
