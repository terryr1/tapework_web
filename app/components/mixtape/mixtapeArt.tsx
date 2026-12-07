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
import { TileWave, useTileBands } from './tileWave';

type Props = {
    clipDetailsList: ClipDetails[];
    onArtClick: Function[];
    style?: StyleProp<ViewStyle>;
    widthPercentage: number;
    grayscale: boolean;
    // Each tile shows a wave that moves with its own layer (the player's art)
    wave?: boolean;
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
            // Big 2x2 lead tile, two singles down the right, a single and a
            // wide tile along the bottom. No tall slivers, and the centered
            // reel lands inside the lead tile instead of on a seam.
            return {
                rows: 3,
                cols: 3,
                positions: [
                    { row: 0, col: 0, rowSpan: 2, colSpan: 2 },
                    { row: 0, col: 2 },
                    { row: 1, col: 2 },
                    { row: 2, col: 0 },
                    { row: 2, col: 1, colSpan: 2 }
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
    const tileBands = useTileBands(props.clipDetailsList, !!props.wave);

    // Single image - use original simple layout
    if (props.clipDetailsList.length === 1) {
        return (
            <View style={[styles.container, props.style]}>
                {/* Behind the art, so only the crests outside its edges show */}
                {props.wave && (
                    <TileWave left={0} top={0} width={drawWidth} height={drawWidth} radius={5} bands={tileBands[0]} />
                )}
                <TouchableOpacity onPress={() => props.onArtClick[0]()}>
                    <Image
                        source={{ uri: props.clipDetailsList[0].artUri }}
                        {...ART_IMAGE_PROPS}
                        style={{
                            width: drawWidth,
                            height: drawWidth,
                            borderRadius: 5,
                            backgroundColor: TILE_BACKGROUND,
                            opacity: props.clipDetailsList[0].enabled ? 1 : .25
                        }}
                    />
                </TouchableOpacity>
            </View>
        );
    }

    // Multiple images - use grid layout
    return (
        <View style={[styles.container, props.style]}>
            <View style={[styles.gridContainer, { width: drawWidth, height: drawWidth, }]}>
                {/* Every tile's wave first, behind all the art, so only the
                    crests pushing out of each tile's edges show */}
                {props.wave && props.clipDetailsList.map((_, index) => {
                    const pos = layout.positions[index];
                    if (!pos || index >= tileBands.length) return null;
                    const width = cellSize * (pos.colSpan || 1);
                    const height = cellSize * (pos.rowSpan || 1);
                    return (
                        <TileWave
                            key={`wave-${index}`}
                            left={pos.col * cellSize + padding}
                            top={pos.row * cellSize + padding}
                            width={width - padding * 2}
                            height={height - padding * 2}
                            radius={5}
                            bands={tileBands[index]}
                        />
                    );
                })}
                {props.clipDetailsList.map((clip, index) => {
                    const pos = layout.positions[index];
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
                            <TouchableOpacity onPress={() => props.onArtClick[index]()}>
                                <Image
                                    source={{ uri: clip.artUri }}
                                    {...ART_IMAGE_PROPS}
                                    style={{
                                        width: '100%',
                                        height: '100%',
                                        backgroundColor: TILE_BACKGROUND,
                                        opacity: clip.enabled ? 1 : .25
                                    }}
                                />
                            </TouchableOpacity>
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
        // Visible, so the tiles' waves can push out past the art's edges
        overflow: 'visible',
        borderRadius: 0,
        // Shows through as padding between images
    },
    loading: {
        width: 200,
        height: 125,
        backgroundColor: '#ddd',
    },
});