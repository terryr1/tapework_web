import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import ReanimatedSwipeable, { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { MaterialSymbol } from './materialSymbols';

// Width of each button revealed by swiping (edit, then delete)
const ACTION_WIDTH = 72;

type Props = {
    children: React.ReactNode;
    // Deletes the row. Tapping the revealed button calls it straight away
    // (no confirmation). Resolve false if it failed, to close the row again.
    onDelete: () => Promise<boolean>;
    // When given, an edit button shows left of delete
    onEdit?: () => void;
    // When given, a share button shows left of edit
    onShare?: () => void;
    // Called as the row starts to open, to get things ready (a group tape's link)
    onOpen?: () => void;
    enabled?: boolean;
    containerStyle?: StyleProp<ViewStyle>;
};

/** A row that swipes left to reveal edit (optional) and delete buttons */
export default function SwipeToDelete({ children, onDelete, onEdit, onShare, onOpen, enabled = true, containerStyle }: Props) {
    const swipeable = useRef<SwipeableMethods>(null);
    const [deleting, setDeleting] = useState(false);

    if (!enabled) return <>{children}</>;

    const remove = async () => {
        if (deleting) return;
        setDeleting(true);
        const ok = await onDelete().catch(() => false);
        // On success the row leaves the list; otherwise slide it back
        if (!ok) {
            setDeleting(false);
            swipeable.current?.close();
        }
    };

    const edit = () => {
        // Closed again for when you come back from editing
        swipeable.current?.close();
        onEdit?.();
    };

    const share = () => {
        swipeable.current?.close();
        onShare?.();
    };

    // Share, edit and delete: one button's width each
    const width = ACTION_WIDTH * (1 + (onEdit ? 1 : 0) + (onShare ? 1 : 0));

    return (
        <ReanimatedSwipeable
            ref={swipeable}
            friction={1.5}
            rightThreshold={width / 2}
            overshootRight={false}
            onSwipeableWillOpen={() => onOpen?.()}
            containerStyle={containerStyle}
            renderRightActions={(_progress, translation) => (
                <Actions
                    translation={translation}
                    width={width}
                    deleting={deleting}
                    onDelete={remove}
                    onEdit={onEdit ? edit : undefined}
                    onShare={onShare ? share : undefined}
                />
            )}
        >
            {children}
        </ReanimatedSwipeable>
    );
}

function Actions({ translation, width, deleting, onDelete, onEdit, onShare }: {
    translation: SharedValue<number>;
    width: number;
    deleting: boolean;
    onDelete: () => void;
    onEdit?: () => void;
    onShare?: () => void;
}) {
    // Slides in from the right edge with the row, so it never shows through
    // the (see-through) row while dragging
    const style = useAnimatedStyle(() => ({
        transform: [{ translateX: Math.max(0, width + translation.value) }],
    }));
    return (
        <Animated.View style={[styles.actions, { width }, style]}>
            {onShare && (
                <Pressable
                    style={[styles.button, styles.editButton]}
                    onPress={onShare}
                    disabled={deleting}
                    accessibilityRole="button"
                    accessibilityLabel="Share tape"
                    hitSlop={6}
                >
                    <MaterialSymbol name="ios_share" size={24} color="#fff" />
                </Pressable>
            )}
            {onEdit && (
                <Pressable
                    style={[styles.button, styles.editButton]}
                    onPress={onEdit}
                    disabled={deleting}
                    accessibilityRole="button"
                    accessibilityLabel="Edit tape"
                    hitSlop={6}
                >
                    <MaterialSymbol name="edit" size={24} color="#fff" />
                </Pressable>
            )}
            <Pressable
                style={[styles.button, styles.deleteButton]}
                onPress={onDelete}
                disabled={deleting}
                accessibilityRole="button"
                accessibilityLabel="Delete tape"
                hitSlop={6}
            >
                {deleting
                    ? <ActivityIndicator color="#fff" />
                    : <MaterialSymbol name="delete" size={24} color="#fff" />}
            </Pressable>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    actions: {
        flexDirection: 'row',
    },
    button: {
        flex: 1,
        marginLeft: 8,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    // Same see-through white as the selected row, so red stays for delete
    editButton: {
        backgroundColor: 'rgba(255,255,255,0.18)',
    },
    deleteButton: {
        backgroundColor: '#FF2400',
    },
});
