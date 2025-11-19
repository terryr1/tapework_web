import { Canvas, Group, Path, Image as SkImage, Skia, useImage } from "@shopify/react-native-skia";
import { StyleProp, ViewStyle } from "react-native";

type Props = {
    size: number;             // width of tape
    artUri: string;           // album art url or file path
    style?: StyleProp<ViewStyle>;
};

export default function MixtapeArt({ size, artUri, style }: Props) {
    // Load album art
    const albumArt = useImage(artUri);

    const tapePathD = "m 0,0 c 2.46549,0 4.45037994,1.98489 4.45037994,4.45038 v 27.80088 c 0,2.46549 1.98488994,4.45038 4.45037994,4.45038 h 49.91582 c 2.46548,0 4.45037,-1.98489 4.45037,-4.45038 v -27.80088 c 0,-2.46549 -1.98489,-4.45038 -4.45037,-4.45038 z m 13.04106,13.8622 a 4.6386662,4.6386662 0 0 1 4.63848,4.63848 4.6386662,4.6386662 0 0 1 -4.63848,4.63899 4.6386662,4.6386662 0 0 1 -4.63899,-4.63899 4.6386662,4.6386662 0 0 1 4.63899,-4.63848 z m 23.9541,0.0176 a 4.6386662,4.6386662 0 0 1 4.63899,4.63848 4.6386662,4.6386662 0 0 1 -4.63899,4.63899 4.6386662,4.6386662 0 0 1 -4.63848,-4.63899 4.6386662,4.6386662 0 0 1 4.63848,-4.63848 z";
    // Parse SVG into a Skia path
    const tapePath = Skia.Path.MakeFromSVGString(tapePathD);

    if (!tapePath || !albumArt) return null;

    // Calculate scaling to fit your target size
    const bounds = tapePath.getBounds();
    const scale = size / bounds.width;


    return (
        <Canvas style={[{ width: size, height: bounds.height * scale }, style]}>
            <Group transform={[{ scale }]}>

                {/* Masked album art */}
                <Group clip={tapePath}>
                    <SkImage
                        image={albumArt}
                        x={bounds.x}
                        y={bounds.y}
                        width={bounds.width}
                        height={bounds.height}
                        fit="cover"
                    />
                </Group>

                {/* Draw the tape outline on top (optional) */}
                <Group>
                    <Path
                        path={tapePath}
                        color="rgb(20,20,20)"
                        style="stroke"
                        strokeWidth={4 / scale}
                    />
                </Group>

            </Group>
        </Canvas>
    );
}