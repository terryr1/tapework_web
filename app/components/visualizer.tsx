import { Dimensions, StyleProp, ViewStyle } from 'react-native';

import { Canvas, Group, Path, Rect, Skia } from "@shopify/react-native-skia";
import { useEffect } from 'react';
import {
    Easing,
    useDerivedValue, useSharedValue,
    withTiming
} from "react-native-reanimated";
import { getLuminance, primaryColor } from '../constants';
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

    // const outerClip = Skia.Path.Make();

    // const rrect = Skia.RRectXY(
    //     { x: 0, y: 0, width, height },
    //     50,
    //     50
    // );

    // outerClip.addRRect(rrect);

    // const topRoundedMaskPath = Skia.Path.Make();
    // topRoundedMaskPath.addRRect(
    //     Skia.RRect(
    //         { x: 0, y: 0, width, height },
    //         0, 0,   // top corners
    //         50, 50  // bottom corners rounded
    //     )
    // );

    // // final clip = top rounded rect ∩ wave clip
    // const grayClip = useDerivedValue(() => {
    //     const p = Skia.Path.Make();
    //     p.op(topRoundedMaskPath, topArea.value, PathOp.Intersect);
    //     return p;
    // });


    const radius = 30;
    const offsetY = 99;
    const offsetY2 = 100;


    // Bottom-left concave corner
    const bottomLeft = Skia.Path.Make();
    bottomLeft.moveTo(0, height - radius - offsetY2); // translate up
    bottomLeft.addArc(
        { x: 0, y: height - 2 * radius - offsetY2, width: radius * 2, height: radius * 2 },
        180,
        -90
    );
    bottomLeft.lineTo(0, height - offsetY2);
    bottomLeft.close();


    // Top-right concave corner
    const topRight = Skia.Path.Make();
    topRight.moveTo(width - radius, offsetY);
    topRight.addArc(
        { x: width - 2 * radius, y: offsetY, width: radius * 2, height: radius * 2 },
        270,   // start angle (top)
        90     // sweep angle (downwards)
    );
    topRight.lineTo(width, offsetY);
    topRight.close();

    // Bottom-right concave corner
    const bottomRight = Skia.Path.Make();
    bottomRight.moveTo(width - radius, height - offsetY2);
    bottomRight.addArc(
        { x: width - 2 * radius, y: height - 2 * radius - offsetY2, width: radius * 2, height: radius * 2 },
        0,
        90
    );
    bottomRight.lineTo(width, height - offsetY2);
    bottomRight.close();

    // Top-left concave corner
    const topLeft = Skia.Path.Make();
    topLeft.moveTo(0, radius + offsetY); // move down by offset
    topLeft.addArc(
        { x: 0, y: offsetY, width: radius * 2, height: radius * 2 },
        180,   // start angle (left side)
        90     // sweep angle (downwards)
    );
    topLeft.lineTo(0, offsetY);
    topLeft.close();


    return (
        <Canvas style={[{ width: width, height }, props.style]}>

            {/* TOP REGION CLIPPED */}
            <Group clip={topArea}>
                <Rect x={0} y={0} width={width} height={height} color={primaryColor} />
            </Group>

            {/* BOTTOM BACKGROUND CLIPPED */}
            <Group clip={bottomArea}>
                <Rect x={0} y={0} width={width} height={height} color={accentColor} />
            </Group>

            <Path
                path={wavePath}
                strokeWidth={getLuminance(accentColor) > 150 ? 1 : 1}
                style={'stroke'}
                color={getLuminance(accentColor) > 150 ? accentColor : accentColor} //'#e4501e'
            />
            {/* <Path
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
            /> */}
            {/* {props.duration > 0 && circlePos ?
                <Circle
                    cx={circlePos.value.x}
                    cy={circlePos.value.y}
                    r={8}
                    color='#e4501e'
                /> : <></>
            } */}
            {/* CUT OUT concave bottom corners */}

            {/* {props.corners ? <Path path={bottomLeft} color="white" style="fill" /> : <></>} */}
            {/* {props.corners ? <Path path={bottomRight} color="white" style="fill" /> : <></>} */}
            {/* <Path path={topLeft} color="rgb(20,20,20)" style="fill" /> */}
            {/* <Path path={topRight} color="rgb(20,20,20)" style="fill" /> */}
        </Canvas>
    );

}