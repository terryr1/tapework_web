import {
    Canvas,
    PaintStyle,
    Path,
    Skia,
    TileMode,
    vec
} from "@shopify/react-native-skia";
import React from "react";
import { Dimensions, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
  
  const { width: screenWidth } = Dimensions.get("window");

  type Props = {
    colors: Array<string>;             // width of tape
    style?: StyleProp<ViewStyle>;
    rows: number;
};
  
  const DotGrid = (props: Props) => {
    const rows = props.rows;
    const cols = 45;
    const dotSize = 5;
    const spacing = 12;
  
    const gridWidth = cols * spacing;
    const gridHeight = rows * spacing;
    const paddingX = (screenWidth - gridWidth) / 2;
  
    // Build dot path
    const path = Skia.Path.Make();
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        path.addCircle(paddingX + j * spacing, i * spacing, dotSize);
      }
    }
  
    // ---- Build the paint object ----
    const paint = Skia.Paint();
    paint.setStyle(PaintStyle.Fill);

    const skiaColors = props.colors.map(color => Skia.Color(color));
  
    // ---- Build gradient ----
    const shader = Skia.Shader.MakeLinearGradient(
      vec(0, 0),
      vec(0, gridHeight), skiaColors,
      null,
      TileMode.Clamp
    );
  
    paint.setShader(shader);
  
    return (
      <View style={[styles.container, props.style]}>
        <Canvas style={{ width: screenWidth, height: gridHeight }}>
          <Path path={path} paint={paint} />
        </Canvas>
      </View>
    );
  };
  
  const styles = StyleSheet.create({
    container: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
    },
  });
  
  export default DotGrid;