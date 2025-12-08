import React from "react";
import { Dimensions, View } from "react-native";

const { width } = Dimensions.get("window");

type ClusterProps = {
  mainComponent: React.ReactNode; // anything you want in the center
  smallComponents: React.ReactNode[]; // array of components around the main
  mainSize?: number; // optional, default 120
  smallSize?: number; // optional, default 60
  radius?: number; // distance of small components from main, default 100
};

export default function ComponentCluster({
  mainComponent,
  smallComponents,
  mainSize = 120,
  smallSize = 60,
  radius = 100,
}: ClusterProps) {
  const centerX = width / 2 - mainSize / 2;

  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
      {/* Main component */}
      <View
        style={{
          width: mainSize,
          height: mainSize,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        {mainComponent}
      </View>

      {/* Small components */}
      {smallComponents.map((comp, i) => {
        const angle = (i / smallComponents.length) * 2 * Math.PI;
        const left = centerX + radius * Math.cos(angle);
        const top = radius * Math.sin(angle);

        return (
          <View
            key={i}
            style={{
              width: smallSize,
              height: smallSize,
              position: "absolute",
              left,
              top,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            {comp}
          </View>
        );
      })}
    </View>
  );
}