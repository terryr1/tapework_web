import { Dimensions, StyleProp, ViewStyle } from 'react-native';

import { Canvas, Circle, Path, Skia } from "@shopify/react-native-skia";
import { useEffect } from 'react';
import {
    Easing,
    useDerivedValue, useSharedValue,
    withTiming
} from "react-native-reanimated";


export interface RecorderProps {
    updateRecording: Function
}

type Props = {
    heights: Array<number>,
    currentTime: number,
    duration: number,
    style?: StyleProp<ViewStyle>;
};

export default function Visualizer(props: Props) {

    const heights = props.heights;
    const progress = useSharedValue(0);

    
    if (props.duration > 0) {
        progress.value = withTiming(props.currentTime / props.duration, {
            duration: 16,  // ~60 FPS
            easing: Easing.ease
        });
    }

    const width = Dimensions.get("window").width;
    const height = 100;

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
            const offset = 310;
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

    const wavePath2 = useDerivedValue(() => {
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

            const y = midY;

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
    }, []);

    const circlePos = useDerivedValue(() => {
        const path = wavePath2.value;

        if (!path) return { x: 0, y: 0 };

        const length = width - 125

        const d = progress.value * length; // distance along line

        const { x, y } = path.getPoint(d);

        return { x, y };
    });

    return (
        <Canvas style={[{ width: width, height }, props.style]}>
            <Path
                path={wavePath}
                strokeWidth={7}
                style={'stroke'}
                color={'#e4501e'}
            />
            <Path
                path={wavePath2}
                strokeWidth={7}
                style={'stroke'}
                color={'#ff8123'}
                transform={[{ translateY: 10 }]}
            />
            <Path
                path={wavePath}
                strokeWidth={7}
                style={'stroke'}
                color={'#ffb41d'}
                transform={[{ translateY: 20 }]}
            />
            <Path
                path={wavePath2}
                strokeWidth={7}
                style={'stroke'}
                color={'#31a7a6'}
                transform={[{ translateY: 30 }]}
            />
            {props.duration > 0 && circlePos ?
                <Circle
                    cx={circlePos.value.x}
                    cy={circlePos.value.y}
                    r={8}
                    color='rgb(39, 134, 133)'
                    transform={[{ translateY: 30 }]}
                /> : <></>
            }

        </Canvas>
    );

}