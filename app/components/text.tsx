import React from 'react';
import { Text as RNText, StyleSheet, TextProps } from 'react-native';

export function Text(props: TextProps) {
  return <RNText {...props} style={[styles.text, props.style]} />;
}

export function BoldText(props: TextProps) {
    return <RNText {...props} style={[styles.boldText, props.style]} />;
  }

const styles = StyleSheet.create({
  text: {
    fontFamily: 'Quicksand_400Regular', // Your loaded font
  },
  boldText: {
    fontFamily: 'Quicksand_600SemiBold', // Your loaded font
  },
});

export default null;