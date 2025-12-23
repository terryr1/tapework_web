import { Quicksand_400Regular, Quicksand_600SemiBold, useFonts } from '@expo-google-fonts/dev';
import { DefaultTheme, ThemeProvider } from '@react-navigation/native';
import {
  QueryClient,
  QueryClientProvider
} from '@tanstack/react-query';
import { Stack } from 'expo-router';
import 'react-native-reanimated';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { AudioPlayerProvider } from './components/AudioPlayerContext';
import { ColorProvider, useAccentColor } from './components/ColorContext';
import { primaryColor } from './constants';

export const unstable_settings = {
  anchor: '(tabs)',
};

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { accentColor } = useAccentColor();

  const queryClient = new QueryClient();

  let [fontsLoaded] = useFonts({
    Quicksand_600SemiBold,
    Quicksand_400Regular, // Add all desired font styles here
  });

  if (!fontsLoaded) {
    return null; // Or show a loading splash screen
  }

  const MyTheme = {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      background: 'rgb(60, 60, 60)',
      primary: 'rgb(255, 45, 85)',
      card: 'rgb(0, 0, 0)',
      text: 'rgb(0, 0, 0)',
      border: 'rgb(0, 0, 0)',
      notification: 'rgb(0, 0, 0)',
    }
  };


  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={MyTheme}>
        <ColorProvider>
          <AudioPlayerProvider>
            <Stack
              screenOptions={{
                contentStyle: { backgroundColor: primaryColor },
                animation: 'none'
              }}>
              <Stack.Screen name="pages/auth" options={{ headerShown: false }} />
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="pages/artist" options={{ headerShown: false }} />
              <Stack.Screen name="pages/player" options={{ headerShown: false }} />
              <Stack.Screen name="pages/recorder" options={{ headerShown: false }} />
            </Stack>
          </AudioPlayerProvider>
        </ColorProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
