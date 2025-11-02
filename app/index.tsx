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

// Optionally import the services that you want to use
// import {...} from 'firebase/auth';
// import {...} from 'firebase/database';
// import {...} from 'firebase/firestore';
// import {...} from 'firebase/functions';
// import {...} from 'firebase/storage';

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

  // const {
  //   isPlaying,
  //   isLoading,
  //   freqs,
  //   handlePlayPause,
  //   percentComplete,
  //   audioBuffer,
  // } = useAudioPlayer(require('../assets/IGottaFeeling.mp3'));
  return <Redirect href="/auth" />;

  return (
    <View style={styles.container}>
      <View style={styles.topSection}>
        <View style={styles.options}>
          <BoldText style={styles.optionName}>Discover</BoldText>
          <Text style={styles.optionName}>Local</Text>
          <Text style={styles.optionName}>Feed</Text>
        </View>
        <Ionicons name="settings" size={35} color={textColor} />
      </View>
      {/* <View style={styles.topSection}>
        <View style={styles.options}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1 }}
          >
            <BoldText style={styles.artistPageName} numberOfLines={1} ellipsizeMode='clip'>Black Eyed Peas</BoldText>
          </ScrollView>

          <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >Where Is The Love</Text>
          <BoldText style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >I Gotta Feeling</BoldText>
          <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >Meet Me Halfway</Text>
          <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >My Humps</Text>
          <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >Imma Be</Text>
          <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >Let's Get It Started</Text>
          <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >Boom Boom Pow</Text>
        </View>
        <Ionicons name="chevron-back" size={35} color={textColor} />
      </View> */}

      {/* <FrequencyChart data={freqs} dataSize={FFT_SIZE / 2} /> */}

      <View style={styles.bottomContainer}>
        <BoldText style={styles.songName}>I Gotta Feeling</BoldText>
        <Text style={styles.artistName}>Black Eyed Peas</Text>
        <View style={styles.bottomSection}>
          <Cassette height={150} style={styles.cassette} color={textColor} />
          {/* <Animated.View
        style={{ width: 100, height: 100, backgroundColor: 'green', opacity }}
      /> */}
          <View style={styles.controls}>
            <Record height={30} color={textColor} />
            <Play height={30} color={textColor} />
            <Rewind height={30} color={textColor} />
            <Forward height={30} color={textColor} />
            <Plus height={30} color={textColor} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 100,
    flex: 1, // This ensures the View takes up the entire screen
    justifyContent: 'space-between', // Centers content vertically
    alignItems: 'center', // Centers content horizontally
  },
  artistPageName: {
    color: textColor,
    fontSize: 26,
    fontWeight: '400',
    marginBottom: 10,
    letterSpacing: 0.5,
    textAlign: 'left',
    maxWidth: '90%', // keep it from overflowing horizontally
  },
  artistPageSongName: {
    color: textColor,
    fontSize: 18,
    fontWeight: '400',
    marginBottom: 10,
    letterSpacing: 0.5,
    textAlign: 'left',
    maxWidth: '90%', // keep it from overflowing horizontally
  },
  bottomContainer: {
    flex: 1, // This ensures the View takes up the entire screen
    justifyContent: 'flex-end', // Centers content vertically
    alignItems: 'center', // Centers content horizontally
  },
  optionIndicator: {
    height: 10,
    width: 10,
    borderRadius: 5,
    marginBottom: 12,
    marginTop: 11,
    marginRight: 11,
  },
  optionIndicators: {
    alignItems: 'flex-start', // Centers content horizontally
    gap: 12,
  },
  options: {
    flex: 1, // This ensures the View takes up the entire screen
    justifyContent: 'flex-end', // Centers content vertically
    alignItems: 'flex-start', // Centers content horizontally
  },
  topSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '75%',
    marginBottom: 60,
  },
  bottomSection: {
    alignItems: 'center',
    paddingBottom: 40, // Bottom spacing for safe area
  },
  cassette: {
    marginBottom: 60,
  },
  songName: {
    color: textColor,
    fontSize: 26,
    fontWeight: '500',
    marginBottom: 12,
    letterSpacing: 0.5,
    textAlign: 'center',
    maxWidth: '90%', // keep it from overflowing horizontally
  },
  optionName: {
    color: textColor,
    fontSize: 22,
    marginBottom: 20,
    letterSpacing: 0.5,
    textAlign: 'center',
    maxWidth: '90%', // keep it from overflowing horizontally
  },
  artistName: {
    color: textColor,
    fontSize: 18,
    fontWeight: '400',
    marginBottom: 20,
    letterSpacing: 0.5,
    textAlign: 'center',
    maxWidth: '90%', // keep it from overflowing horizontally
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '75%',
    marginBottom: 60,
  },
  text: {
    color: 'white', // Sets the text color to white for contrast
    fontSize: 20,
  },
});
