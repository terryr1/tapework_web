import { Canvas, Group, Image, Path, Shadow, Skia, useImage } from '@shopify/react-native-skia';
import React from 'react';
import { Dimensions, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

type Props = {
    artUri: string;
    style?: StyleProp<ViewStyle>;
    widthPercentage: number;
    grayscale: boolean;
};

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function MixtapeArt(props: Props) {
    const image = useImage(props.artUri);

    const pathData = "m -491.21475,-382.61593 c -2.46549,0 -4.45038,1.98489 -4.45038,4.45038 v 27.80088 c 0,2.46549 1.98489,4.45038 4.45038,4.45038 h 49.91582 c 2.46548,0 4.45037,-1.98489 4.45037,-4.45038 v -27.80088 c 0,-2.46549 -1.98489,-4.45038 -4.45037,-4.45038 z m 13.04106,13.8622 a 4.6386662,4.6386662 0 0 1 4.63848,4.63848 4.6386662,4.6386662 0 0 1 -4.63848,4.63899 4.6386662,4.6386662 0 0 1 -4.63899,-4.63899 4.6386662,4.6386662 0 0 1 4.63899,-4.63848 z m 23.9541,0.0176 a 4.6386662,4.6386662 0 0 1 4.63899,4.63848 4.6386662,4.6386662 0 0 1 -4.63899,4.63899 4.6386662,4.6386662 0 0 1 -4.63848,-4.63899 4.6386662,4.6386662 0 0 1 4.63848,-4.63848 z";

    // Original SVG size used to calculate scale
    const svgWidth = 58.816559;
    const svgHeight = 36.701637;

    const scale = (SCREEN_WIDTH * props.widthPercentage) / svgWidth;
    const canvasContentWidth = svgWidth * scale;
    const canvasContentHeight = svgHeight * scale;

    // Padding around the mixtape so shadow can show.
    // Increase if you want more space for shadow (this is per-side padding).
    const PADDING = 20;

    // Full canvas size
    const canvasWidth = Math.ceil(canvasContentWidth + PADDING * 2);
    const canvasHeight = Math.ceil(canvasContentHeight + PADDING * 2);

    // Create the path and apply transformations (scale + initial translate)
    const path = Skia.Path.MakeFromSVGString(pathData);
    if (!path) return null;

    // First transform: translate original SVG origin, then scale
    const matrix = Skia.Matrix();
    matrix.translate(495.66508 * scale, 382.61593 * scale);
    matrix.scale(scale, scale);
    path.transform(matrix);

    // SECOND transform: shift path by PADDING so the mixtape is centered inside the larger canvas
    const padMatrix = Skia.Matrix();
    padMatrix.translate(PADDING, PADDING);
    path.transform(padMatrix);

    if (!image) {
        return <View style={styles.container}><View style={styles.loading} /></View>;
    }

    // -------------------------------
    // Centering the image inside the content area (not the whole canvas)
    // compute draw rect as if content area is at (0,0), then offset by PADDING
    // -------------------------------
    const imgAspect = image.width() / image.height();
    const contentAspect = canvasContentWidth / canvasContentHeight;

    let drawWidth = canvasContentWidth;
    let drawHeight = canvasContentHeight;
    let drawX = 0;
    let drawY = 0;

    if (imgAspect > contentAspect) {
        // image wider than content -> match height, crop left/right
        drawHeight = canvasContentHeight;
        drawWidth = drawHeight * imgAspect;
        drawX = (canvasContentWidth - drawWidth) / 2;
    } else {
        // image taller -> match width, crop top/bottom
        drawWidth = canvasContentWidth;
        drawHeight = drawWidth / imgAspect;
        drawY = (canvasContentHeight - drawHeight) / 2;
    }

    // offset by padding so the image aligns with the translated path
    drawX += PADDING;
    drawY += PADDING;
    // -------------------------------

    return (
        <View style={[styles.container, props.style]}>
            <Canvas style={{ width: canvasWidth, height: canvasHeight, backgroundColor: 'transparent' }}>
                {/* Shadow drawn on the path (path has been translated by PADDING already) */}
                <Group>
                    {!props.grayscale ? <>
                        {/* <Shadow dx={0} dy={10} blur={5} color={'black'} /> */}
                        <Shadow dx={0} dy={-10} blur={5} color={'black'} />
                    </> : <></>}
                    <Path path={path} color="white" style="fill" />
                </Group>

                {/* Clipped album art, positioned and sized so it's centered within the mixtape area */}
                <Group clip={path}>
                    <Image
                        image={image}
                        fit="cover"
                        x={drawX}
                        y={drawY}
                        width={drawWidth}
                        height={drawHeight}
                    >
                        {/* {props.grayscale ? (<ColorMatrix
          matrix={[
            0.2126, 0.7152, 0.0722, 0, 0,   // Red channel
            0.2126, 0.7152, 0.0722, 0, 0,   // Green channel
            0.2126, 0.7152, 0.0722, 0, 0,   // Blue channel
            0,      0,      0,      1, 0    // Alpha channel
          ]}
        />) : <></>} */}

                    </Image>
                </Group>
            </Canvas>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        // do NOT use flex:1 here if you want the canvas to keep its own size;
        // but keeping as-is from your original code — adjust if needed.
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: 'transparent',
    },
    loading: {
        width: 200,
        height: 125,
        backgroundColor: '#ddd',
    },
});