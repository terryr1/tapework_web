// Crash reporting (Crashlytics)
import { setCrashUser } from '@/services/crashReporting';
// Firebase (with saved sign-in), before any screen uses it
import '@/services/firebase';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { Quicksand_400Regular, Quicksand_600SemiBold, useFonts } from '@expo-google-fonts/dev';
import { DefaultTheme, ThemeProvider } from '@react-navigation/native';
import {
  focusManager,
  QueryClient,
  QueryClientProvider
} from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { AudioPlayerProvider } from './components/AudioPlayerContext';
import { ColorProvider, useAccentColor } from './components/ColorContext';
import { NowPlayingProvider } from './components/NowPlayingContext';
import LockScreenControls from './components/lockScreenControls';
import { primaryColor } from './constants';


// Created once for the whole app. It used to be created inside RootLayout, so
// every re-render of the root (e.g. when fonts finish loading) threw away all
// cached API data and every screen refetched from scratch.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Cached data is shown instantly and refreshed quietly once it's 30
      // seconds old (see tapeworkFunctions.ts)
      staleTime: 30 * 1000,
      gcTime: 60 * 60 * 1000,
    },
  },
});

// Coming back to the app refreshes what's on screen. React Query does this
// for browser tabs by itself; in React Native it has to be told when the
// app is in front.
focusManager.setEventListener((setFocused) => {
  if (Platform.OS === 'web') return;
  const subscription = AppState.addEventListener('change', (state) => setFocused(state === 'active'));
  return () => subscription.remove();
});

// Crash reports say which user they came from (their uid only)
onAuthStateChanged(getAuth(), (user) => setCrashUser(user?.uid ?? null));

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const { accentColor } = useAccentColor();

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
    // Needed for swipe gestures (swipe a tape left to delete it)
    <GestureHandlerRootView style={{ flex: 1 }}>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={MyTheme}>
        <ColorProvider>
          <AudioPlayerProvider>
            {/* The song every player screen shows, kept in sync across tabs */}
            <NowPlayingProvider>
            {/* Play/pause, skip and the song on the lock screen and in Control Center */}
            <LockScreenControls />
            <Stack
              screenOptions={{
                contentStyle: { backgroundColor: primaryColor },
                animation: 'none'
              }}>
              <Stack.Screen name="pages/auth" options={{ headerShown: false }} />
              <Stack.Screen name="index" options={{ headerShown: false }} />
              <Stack.Screen name="pages/artist" options={{ headerShown: false }} />
              {/* Feed | Liked | You, with the tab bar */}
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="pages/player" options={{ headerShown: false }} />
              <Stack.Screen name="pages/recorder" options={{ headerShown: false }} />
              <Stack.Screen name="pages/profile" options={{ headerShown: false }} />
              {/* A shared tape link (tapework-prod.web.app/t/<tape>) */}
              <Stack.Screen name="t/[id]" options={{ headerShown: false }} />
            </Stack>
            </NowPlayingProvider>
          </AudioPlayerProvider>
        </ColorProvider>
      </ThemeProvider>
    </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
