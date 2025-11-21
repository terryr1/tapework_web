import { Canvas, Group, Image, Skia, useImage } from '@shopify/react-native-skia';
import React from 'react';
import { Dimensions, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

type Props = {
    // size: number;             // width of tape
    artUri: string;           // album art url or file path
    style?: StyleProp<ViewStyle>;
};


const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function MixtapeArt(props: Props) {
  // Load your image - replace with your actual image path or URL
  const image = useImage(props.artUri);
  // Or for remote images:
  // const image = useImage('https://example.com/your-image.jpg');

  // SVG path data from your SVG file (the "d" attribute)
  const pathData = "m -491.21475,-382.61593 c -2.46549,0 -4.45038,1.98489 -4.45038,4.45038 v 27.80088 c 0,2.46549 1.98489,4.45038 4.45038,4.45038 h 49.91582 c 2.46548,0 4.45037,-1.98489 4.45037,-4.45038 v -27.80088 c 0,-2.46549 -1.98489,-4.45038 -4.45037,-4.45038 z m 13.04106,13.8622 a 4.6386662,4.6386662 0 0 1 4.63848,4.63848 4.6386662,4.6386662 0 0 1 -4.63848,4.63899 4.6386662,4.6386662 0 0 1 -4.63899,-4.63899 4.6386662,4.6386662 0 0 1 4.63899,-4.63848 z m 23.9541,0.0176 a 4.6386662,4.6386662 0 0 1 4.63899,4.63848 4.6386662,4.6386662 0 0 1 -4.63899,4.63899 4.6386662,4.6386662 0 0 1 -4.63848,-4.63899 4.6386662,4.6386662 0 0 1 4.63848,-4.63848 z";

  // SVG dimensions from your file (in mm, converted to a reasonable scale)
  const svgWidth = 58.816559;
  const svgHeight = 36.701637;
  
  // Scale factor to fit your screen nicely
  const scale = (SCREEN_WIDTH * 0.9) / svgWidth;
  const canvasWidth = svgWidth * scale;
  const canvasHeight = svgHeight * scale;

  // Create the path and apply transformations
  const path = Skia.Path.MakeFromSVGString(pathData);
  if (!path) return null;

  // Transform to account for the original SVG transform and scale
  const matrix = Skia.Matrix();
  matrix.translate(495.66508 * scale, 382.61593 * scale);
  matrix.scale(scale, scale);
  path.transform(matrix);

  if (!image) {
    return <View style={styles.container}><View style={styles.loading} /></View>;
  }

  return (
    <View style={[styles.container, props.style]}>
      <Canvas style={{ width: canvasWidth, height: canvasHeight, backgroundColor: 'transparent' }}>
        <Group clip={path}>
          <Image
            image={image}
            fit="cover"
            x={0}
            y={0}
            width={canvasWidth}
            height={canvasHeight}
          />
        </Group>
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent', // Changed from '#f0f0f0'
  },
  loading: {
    width: 200,
    height: 125,
    backgroundColor: '#ddd',
  },
});