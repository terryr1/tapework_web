
import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { Redirect } from 'expo-router';
import { initializeApp } from 'firebase/app';
import { getAuth, onAuthStateChanged } from "firebase/auth";
import { useEffect, useState } from 'react';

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

  const [curAudio, setCurAudio] = useState('');
  const [duration, setDuration] = useState<number>(30000); // default 30s
  const [unauthorized, setUnauthorized] = useState(true);

  const auth = getAuth();

  useEffect(() => {
    console.log(NativeAudioInterfaceModule.hello());
  }, []);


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
    return <Redirect href="pages/auth" />;
  } else {
    return <Redirect href="pages/player" />;
  }
}
