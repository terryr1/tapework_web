import { Image } from 'expo-image';
import { Platform, StyleSheet } from 'react-native';

import { HelloWave } from '@/components/hello-wave';
import ParallaxScrollView from '@/components/parallax-scroll-view';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Link } from 'expo-router';
import Player from './player';
import Recorder from './recorder';
import { useState, useEffect } from 'react';
import { View, ScrollView, Animated } from 'react-native';
import { BoldText, Text } from './text';
import Cassette from '../assets/svg/cassette.svg';
import Play from '../assets/svg/play.svg';
import Pause from '../assets/svg/pause.svg';
import Plus from '../assets/svg/plus.svg';
import RecordStop from '../assets/svg/record_stop.svg';
import Ionicons from '@expo/vector-icons/Ionicons';
import Record from '../assets/svg/record.svg';
import Rewind from '../assets/svg/rewind.svg';
import Forward from '../assets/svg/forward.svg';
import Back from '../assets/svg/back.svg';
import { useAudioPlayer } from './useAudioPlayer';
import { FrequencyChart } from './FrequencyChart';
import { Redirect } from 'expo-router';
import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged } from "firebase/auth";

// Initialize Firebase
const firebaseConfig = {
  apiKey: "AIzaSyCfWQUB3u5odTNKu-s3pqzXI9yMn5l-i3k",
  authDomain: "tapework-4d285.firebaseapp.com",
  projectId: "tapework-4d285",
  storageBucket: "tapework-4d285.firebasestorage.app",
  messagingSenderId: "531944033263",
  appId: "1:531944033263:web:e5f2ad770eebc5ae9cc41a",
  measurementId: "G-0YSCCMLRJL"
};

const app = initializeApp(firebaseConfig);

//we should let ppl pick the background color and auto change textColor based on which color they pick
const textColor = 'black';
export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;

export default function HomeScreen() {

  console.log('Reanimated version:', require('react-native-reanimated').version);


  const mockWaveform = Array.from({ length: 300 }, (_, i) =>
    Math.sin(i / 10) * Math.random()
  );

  const [curAudio, setCurAudio] = useState('');
  const [duration, setDuration] = useState<number>(30000); // default 30s
  const [unauthorized, setUnauthorized] = useState(true);

  const auth = getAuth();


  onAuthStateChanged(auth, (user) => {
    if (user) {
      setUnauthorized(false);
    } else {
      setUnauthorized(true);
    }
  });

  // const {
  //   isPlaying,
  //   isLoading,
  //   freqs,
  //   handlePlayPause,
  //   percentComplete,
  //   audioBuffer,
  // } = useAudioPlayer(require('../assets/IGottaFeeling.mp3'));
  if (unauthorized) {
    return <Redirect href="/auth" />;
  } else {
    return <Redirect href="/player" />;
  }
}
