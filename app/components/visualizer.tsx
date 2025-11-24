import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import { useEffect } from 'react';
import { Dimensions, StyleProp, ViewStyle } from 'react-native';
import {
    Easing,
    useDerivedValue, useSharedValue,
    withTiming
} from "react-native-reanimated";
import { useAccentColor } from './ColorContext';


export interface RecorderProps {
    updateRecording: Function
}

type Props = {
    heights: Array<number>,
    currentTime: number,
    duration: number,
    style?: StyleProp<ViewStyle>;
    corners: boolean;
};

export default function Visualizer(props: Props) {

    const heights = props.heights;
    const progress = useSharedValue(0);
    const { accentColor } = useAccentColor();

    if (props.duration > 0) {
        progress.value = withTiming(props.currentTime / props.duration, {
            duration: 16,  // ~60 FPS
            easing: Easing.ease
        });
    }

    const width = Dimensions.get("window").width;
    const height = 200;

    const waveCount = 7; // number of full crests
    const pointsPerWave = 40; // number of points per crest
    const waveLength = 60;
    const waveClipCount = waveCount + 1;
    const waveClipWidth = waveLength * waveClipCount;
    const totalPoints = pointsPerWave * waveClipCount;

    // Precompute x positions and base sine values
    const xPositions = Array.from({ length: totalPoints }, (_, i) =>
        (i / totalPoints) * waveClipWidth
    );
    const yBase = Array.from({ length: totalPoints }, (_, i) =>
        Math.sin((i / pointsPerWave) * 2 * Math.PI)
    );

    // 1. Shared value per crest
    const crestProgress = Array.from({ length: waveCount }, () =>
        useSharedValue(0)
    );

    // 2. Animate each crest independently
    useEffect(() => {
        crestProgress.forEach((progress, i) => {
            // Animate through all values smoothly
            progress.value = withTiming(heights[i], { duration: 100, easing: Easing.linear })
        });

    }, [heights]);

    const wavePath = useDerivedValue(() => {
        const path = Skia.Path.Make();
        const midY = height / 2;
        const yValues = [];

        for (let i = 0; i < totalPoints; i++) {
            const crestIndex = Math.floor((i % (pointsPerWave * waveCount)) / pointsPerWave);
            const nextCrestIndex = Math.min(crestIndex + 1, waveCount - 1);

            // Local position in current crest (0 → 1)
            const t = (i % pointsPerWave) / pointsPerWave;

            // Smooth interpolation of amplitude
            const amplitude =
                crestProgress[crestIndex].value * (1 - t) +
                crestProgress[nextCrestIndex].value * t;

            const y = midY + yBase[i] * amplitude;

            yValues.push(y);
        }

        //offset here bc its a little off center horizontally
        for (let i = 0; i < totalPoints; i++) {
            const x = xPositions[i];
            const offset = 15;
            const y = yValues[(i + offset) % totalPoints];
            if (i === 0) path.moveTo(x, y);
            else path.lineTo(x, y);
        }

        return path;
    }, [...crestProgress]);

    const wavePath1 = useDerivedValue(() => {
        const path = Skia.Path.Make();
        const midY = height / 2;
        const yValues = [];

        for (let i = 0; i < totalPoints; i++) {
            const crestIndex = Math.floor((i % (pointsPerWave * waveCount)) / pointsPerWave);
            const nextCrestIndex = Math.min(crestIndex + 1, waveCount - 1);

            // Local position in current crest (0 → 1)
            const t = (i % pointsPerWave) / pointsPerWave;

            // Smooth interpolation of amplitude
            const amplitude =
                crestProgress[crestIndex].value * (1 - t) +
                crestProgress[nextCrestIndex].value * t;

            const y = midY - yBase[i] * amplitude;

            yValues.push(y);
        }

        //offset here bc its a little off center horizontally
        for (let i = 0; i < totalPoints; i++) {
            const x = xPositions[i];
            const offset = 310;
            const y = yValues[(i + offset) % totalPoints];
            if (i === 0) path.moveTo(x, y);
            else path.lineTo(x, y);
        }

        return path;
    }, [...crestProgress]);

    const topArea = useDerivedValue(() => {
        const line = wavePath.value;
        if (!line) return Skia.Path.Make();

        const p = Skia.Path.Make();
        p.addPath(line);

        // close upward instead of downward
        p.lineTo(width, 0);   // top right
        p.lineTo(0, 0);       // top left
        p.close();

        return p;
    });

    const bottomArea = useDerivedValue(() => {
        const line = wavePath.value;
        if (!line) return Skia.Path.Make();

        const p = Skia.Path.Make();
        p.addPath(line); // draw wave line

        // Close the shape down to the bottom of the canvas
        p.lineTo(width, height);    // bottom right
        p.lineTo(0, height);        // bottom left
        p.close();

        return p;
    }, [wavePath]);



    return (
        <Canvas style={[{ width: width + 20, height }, props.style]}>

            {/* TOP REGION CLIPPED */}
            {/* <Group clip={topArea}>
                <Rect x={0} y={0} width={width} height={height} color={primaryColor} />
            </Group> */}

            {/* BOTTOM BACKGROUND CLIPPED */}
            {/* <Group clip={bottomArea}>
                <Rect x={0} y={0} width={width} height={height} color={'black'} />
            </Group> */}

            <Path
                path={wavePath}
                strokeWidth={5}
                style={'stroke'}
                color={'rgba(255,255,255,1)'} //'#e4501e'
                strokeCap="round"
                strokeJoin="round"
                // transform={[{ translateX: 2.5 }]}
            />

            
            {/* left end cap */}

        </Canvas>
    );

}