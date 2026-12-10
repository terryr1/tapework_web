import { Image } from 'expo-image';
import React from 'react';
import { Dimensions, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';

// expo-image keeps decoded images in memory and files on disk, shared with the
// header and search. An artist photo loaded once shows instantly everywhere
// after that, including across app restarts. No fade, so cached art just
// appears; each tile's dark background covers the first load.
const ART_IMAGE_PROPS = {
    cachePolicy: 'memory-disk' as const,
    contentFit: 'cover' as const,
    transition: 0,
};
const TILE_BACKGROUND = '#1a1a1a';
import { useAccentColor } from '../ColorContext';
import { ClipDetails } from './mixtape';
import { TileBars, useTileBands } from './tileWave';
import VolumeTile from './volumeTile';
import { useGlobalAudioPlayer } from '../AudioPlayerContext';

// Tiles that can show bars (mixtapeArt's largest layout)
const MAX_BAR_TILES = 9;

type Props = {
    // The art itself, for the first-time tips to highlight
    targetRef?: React.RefObject<View | null>;
    clipDetailsList: ClipDetails[];
    onArtClick: Function[];
    // Press and hold a tile (feed): open that layer's artist
    onArtLongPress?: (index: number) => void;
    style?: StyleProp<ViewStyle>;
    widthPercentage: number;
    grayscale: boolean;
    // Each tile shows a wave that moves with its own layer (the player's art)
    wave?: boolean;
    // Recorder only: hold a tile and move up/down to set its volume
    onVolumeChange?: (index: number, enabled: boolean, volume: number) => void;
};

type LayoutConfig = {
    rows: number;
    cols: number;
    positions: { row: number; col: number; rowSpan?: number; colSpan?: number }[];
};

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const getGridLayout = (count: number): LayoutConfig => {
    switch (count) {
        case 1:
            return {
                rows: 1,
                cols: 1,
                positions: [{ row: 0, col: 0 }]
            };
        case 2:
            return {
                rows: 1,
                cols: 2,
                positions: [
                    { row: 0, col: 0, rowSpan: 2 },
                    { row: 0, col: 1, rowSpan: 2 }
                ]
            };
        case 3:
            return {
                rows: 2,
                cols: 2,
                positions: [
                    { row: 0, col: 0, colSpan: 2 },
                    { row: 1, col: 0 },
                    { row: 1, col: 1 }
                ]
            };
        case 4:
            return {
                rows: 2,
                cols: 2,
                positions: [
                    { row: 0, col: 0 },
                    { row: 0, col: 1 },
                    { row: 1, col: 0 },
                    { row: 1, col: 1 }
                ]
            };
        case 5:
            // The original layout: three tall tiles across the top two
            // rows, then a wide tile and a single along the bottom
            return {
                rows: 2,
                cols: 3,
                positions: [
                    { row: 0, col: 0, rowSpan: 2 },
                    { row: 0, col: 1, rowSpan: 2 },
                    { row: 0, col: 2, rowSpan: 2 },
                    { row: 2, col: 0, colSpan: 2 },
                    { row: 2, col: 2 }
                ]
            };
        case 6:
            return {
                rows: 2,
                cols: 3,
                positions: [
                    { row: 0, col: 0, rowSpan: 2 },
                    { row: 0, col: 1 },
                    { row: 0, col: 2, rowSpan: 2 },
                    { row: 2, col: 0 },
                    { row: 1, col: 1, rowSpan: 2 },
                    { row: 2, col: 2 }
                ]
            };
        case 7:
            return {
                rows: 3,
                cols: 3,
                positions: [
                    { row: 0, col: 0 },
                    { row: 0, col: 1 },
                    { row: 0, col: 2 },
                    { row: 1, col: 0 },
                    { row: 1, col: 1 },
                    { row: 1, col: 2 },
                    { row: 2, col: 0, colSpan: 3 }
                ]
            };
        case 8:
            return {
                rows: 3,
                cols: 3,
                positions: [
                    { row: 0, col: 0 },
                    { row: 0, col: 1 },
                    { row: 0, col: 2 },
                    { row: 1, col: 0 },
                    { row: 1, col: 1 },
                    { row: 1, col: 2 },
                    { row: 2, col: 0 },
                    { row: 2, col: 1, colSpan: 2 }
                ]
            };
        case 9:
            return {
                rows: 3,
                cols: 3,
                positions: [
                    { row: 0, col: 0 },
                    { row: 0, col: 1 },
                    { row: 0, col: 2 },
                    { row: 1, col: 0 },
                    { row: 1, col: 1 },
                    { row: 1, col: 2 },
                    { row: 2, col: 0 },
                    { row: 2, col: 1 },
                    { row: 2, col: 2 }
                ]
            };
        default:
            return { rows: 1, cols: 1, positions: [{ row: 0, col: 0 }] };
    }
};

export default function MixtapeArt(props: Props) {
    const drawWidth = SCREEN_WIDTH * props.widthPercentage;
    const layout = getGridLayout(props.clipDetailsList.length);
    const cellSize = drawWidth / Math.max(layout.rows, layout.cols);
    const padding = 3; // Padding between images
    const { accentColor } = useAccentColor();
    const { values: tileValues, clock } = useTileBands(props.clipDetailsList, !!props.wave);
    const player = useGlobalAudioPlayer();
    const volumeMode = !!props.onVolumeChange;

    // The loaded track a tile plays: the player only loads tiles with audio
    const trackOf = (index: number) => {
        if (!props.clipDetailsList[index]?.streamUri) return -1;
        return props.clipDetailsList.slice(0, index).filter((c) => c.streamUri).length;
    };
    // Live while dragging: hear the new volume at once
    const previewVolume = (index: number, volume: number) => {
        const track = trackOf(index);
        if (track < 0) return;
        player.setTrackVolume(track, volume);
        player.toggleTrack(track, volume > 0);
    };
    // In volume mode the mask does the dimming (0% = off), so the art itself
    // stays at full opacity
    const artOpacity = (clip: ClipDetails) => (volumeMode || clip.enabled ? 1 : .25);

    // Single image - use original simple layout
    if (props.clipDetailsList.length === 1) {
        const clip = props.clipDetailsList[0];
        return (
            <View ref={props.targetRef} collapsable={false} style={[styles.container, props.style]}>
                {/* Sized like the grid's tiles: the recorder's volume tile
                    fills its parent, and an unsized parent left it (and the
                    reel centered on it) out of line */}
                <View style={{ width: drawWidth, height: drawWidth, borderRadius: 5, overflow: 'hidden' }}>
                    <VolumeTile
                        clip={clip}
                        onToggle={() => props.onArtClick[0]()}
                        onLongPress={props.onArtLongPress ? () => props.onArtLongPress?.(0) : undefined}
                        volumeMode={volumeMode}
                        onVolumePreview={(v) => previewVolume(0, v)}
                        onVolumeCommit={(enabled, v) => props.onVolumeChange?.(0, enabled, v)}
                    >
                        <Image
                            source={{ uri: clip.artUri }}
                            {...ART_IMAGE_PROPS}
                            style={{
                                width: drawWidth,
                                height: drawWidth,
                                backgroundColor: TILE_BACKGROUND,
                                opacity: artOpacity(clip),
                            }}
                        />
                    </VolumeTile>
                    {props.wave && (
                        <TileBars tileWidth={drawWidth} tileHeight={drawWidth} tile={0} values={tileValues} clock={clock} />
                    )}
                </View>
            </View>
        );
    }

    // Multiple images - use grid layout
    return (
        <View ref={props.targetRef} collapsable={false} style={[styles.container, props.style]}>
            <View style={[styles.gridContainer, { width: drawWidth, height: drawWidth, }]}>
                {props.clipDetailsList.map((clip, index) => {
                    const pos = layout.positions[index];
                    // No layout for a 10th tile (songs are capped at 9): skip
                    // it rather than crash
                    if (!pos) return null;
                    const width = cellSize * (pos.colSpan || 1);
                    const height = cellSize * (pos.rowSpan || 1);
                    const left = pos.col * cellSize;
                    const top = pos.row * cellSize;

                    return (
                        <View
                            key={index}
                            style={{
                                position: 'absolute',
                                left: left + padding,
                                top: top + padding,
                                width: width - padding * 2,
                                height: height - padding * 2,
                                overflow: 'hidden',
                                borderRadius: 5,
                            }}
                        >
                            <VolumeTile
                                clip={clip}
                                onToggle={() => props.onArtClick[index]()}
                                onLongPress={props.onArtLongPress ? () => props.onArtLongPress?.(index) : undefined}
                                volumeMode={volumeMode}
                                onVolumePreview={(v) => previewVolume(index, v)}
                                onVolumeCommit={(enabled, v) => props.onVolumeChange?.(index, enabled, v)}
                            >
                                <Image
                                    source={{ uri: clip.artUri }}
                                    {...ART_IMAGE_PROPS}
                                    style={{
                                        width: '100%',
                                        height: '100%',
                                        backgroundColor: TILE_BACKGROUND,
                                        opacity: artOpacity(clip),
                                    }}
                                />
                            </VolumeTile>
                            {props.wave && index < MAX_BAR_TILES && (
                                <TileBars
                                    tileWidth={width - padding * 2}
                                    tileHeight={height - padding * 2}
                                    tile={index}
                                    values={tileValues}
                                    clock={clock}
                                />
                            )}
                        </View>
                    );
                })}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    // Floating shadow, like the feed menu's. A bit deeper than the menu's,
    // because a black shadow is harder to see on the dark screen.
    container: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.5,
        shadowRadius: 20,
        elevation: 12,
    },
    gridContainer: {
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 0,
        // Shows through as padding between images
    },
    loading: {
        width: 200,
        height: 125,
        backgroundColor: '#ddd',
    },
});