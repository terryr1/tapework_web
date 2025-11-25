import { Canvas, Rect } from '@shopify/react-native-skia';
import React, { useEffect, useState } from 'react';
import { Dimensions } from 'react-native';

interface EdgeVisualizerProps {
  magnitudes: number[];
  color?: string;
  scale?: number;
  numBars?: number;
}

const EdgeVisualizer: React.FC<EdgeVisualizerProps> = ({
  magnitudes,
  color = '#00ffcc',
  scale = 5,
  numBars = 10,
}) => {
  const { width, height } = Dimensions.get('window');
  const [leftWidths, setLeftWidths] = useState<number[]>(Array(numBars).fill(0));
  const [rightWidths, setRightWidths] = useState<number[]>(Array(numBars).fill(0));

  useEffect(() => {
    if (!magnitudes || magnitudes.length === 0) return;

    const barBins = new Array(numBars).fill(0).map((_, i) => {
      const start = Math.floor((i * magnitudes.length) / numBars);
      const end = Math.floor(((i + 1) * magnitudes.length) / numBars);
      return magnitudes.slice(start, end).reduce((a, b) => a + b, 0) / (end - start);
    });

    // Smooth animation
    setLeftWidths(prev => prev.map((w, i) => w + (barBins[i] * scale - w) * 0.3));
    setRightWidths(prev => prev.map((w, i) => w + (barBins[i] * scale - w) * 0.3));
  }, [magnitudes]);

  const barHeight = height / numBars;

  // Vertical offset to center the bars
  const totalBarsHeight = barHeight * numBars;
  const verticalOffset = (height - totalBarsHeight) / 2;

  return (
    <Canvas style={{ width, height }}>
      {leftWidths.map((w, i) => {
        const y = i * barHeight + verticalOffset;
        const alpha = i < numBars / 2 ? i / (numBars / 2) : (numBars - i - 1) / (numBars / 2);
        const colorWithAlpha = `${color}${Math.floor(alpha * 255).toString(16).padStart(2, '0')}`;

        return (
          <Rect
            key={`left-${i}`}
            x={0}
            y={y}
            width={w / 2} // half width
            height={barHeight}
            color={colorWithAlpha}
          />
        );
      })}

      {rightWidths.map((w, i) => {
        const y = i * barHeight + verticalOffset;
        const alpha = i < numBars / 2 ? i / (numBars / 2) : (numBars - i - 1) / (numBars / 2);
        const colorWithAlpha = `${color}${Math.floor(alpha * 255).toString(16).padStart(2, '0')}`;

        return (
          <Rect
            key={`right-${i}`}
            x={width - w / 2} // half width
            y={y}
            width={w / 2}
            height={barHeight}
            color={colorWithAlpha}
          />
        );
      })}
    </Canvas>
  );
};

export default EdgeVisualizer;