import React from 'react';
import { Dimensions, Image, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useAccentColor } from '../ColorContext';
import { ClipDetails } from './mixtape';

type Props = {
    clipDetailsList: ClipDetails[];
    onArtClick: Function[];
    style?: StyleProp<ViewStyle>;
    widthPercentage: number;
    grayscale: boolean;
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

    // Single image - use original simple layout
    if (props.clipDetailsList.length === 1) {
        return (
            <View style={[styles.container, props.style]}>
                <TouchableOpacity onPress={() => props.onArtClick[0]()}>
                    <Image
                        source={{ uri: props.clipDetailsList[0].artUri }}
                        style={{
                            resizeMode: "cover",
                            width: drawWidth,
                            height: drawWidth,
                            borderRadius: 5,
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
                                    style={{
                                        width: '100%',
                                        height: '100%',
                                        opacity: clip.enabled ? 1 : .25
                                    }}
                                    resizeMode="cover"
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
    container: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 8,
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