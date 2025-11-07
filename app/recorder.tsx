import { Dimensions, StyleSheet, TouchableOpacity } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';
import { Canvas, Path, Skia } from "@shopify/react-native-skia";
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
  useAudioRecorderState,
  useAudioSampleListener
} from 'expo-audio';
import { useRouter } from 'expo-router';
import FFT from 'fft.js';
import { getAuth } from "firebase/auth";
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  Easing,
  useDerivedValue, useSharedValue,
  withSequence,
  withTiming
} from "react-native-reanimated";
import Forward from '../assets/svg/forward.svg';
import Pause from '../assets/svg/pause.svg';
import Play from '../assets/svg/play.svg';
import Plus from '../assets/svg/plus.svg';
import Record from '../assets/svg/record.svg';
import StopRecord from '../assets/svg/record_stop.svg';
import Rewind from '../assets/svg/rewind.svg';
import { BoldText, Text } from './text';


export interface RecorderProps {
  updateRecording: Function
}

//we should let ppl pick the background color and auto change textColor based on which color they pick
const textColor = 'black';
export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const scale = 1;

export default function Player() {

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [audioUri, setAudioUri] = useState('');
  const recorderState = useAudioRecorderState(audioRecorder);
  const player = useAudioPlayer(require('../assets/guitar.mp3'));

  const record = async () => {
    console.log('starting to record');
    await audioRecorder.prepareToRecordAsync();
    audioRecorder.record();
  };

  useAudioSampleListener(player, (sample) => {
    // Use sample.channels array for audio visualization
    const frames = sample.channels[0].frames;

    const fft = new FFT(1024); // window size
    const input = new Array(1024).fill(0);
    const output = new Array(1024).fill(0);

    // each frame:
    for (let i = 0; i < 1024; i++) input[i] = frames[i] || 0;

    fft.realTransform(output, input);
    fft.completeSpectrum(output);

    // compute magnitude
    const magnitudes = output.slice(0, output.length / 2).map(v => Math.abs(v));
    const bass = magnitudes.slice(0, 80);
    const mid = magnitudes.slice(80, 400);
    const treble = magnitudes.slice(400, 512);

    const avg = (arr: Array<number>) => {
      return arr.reduce((a, b) => a + b, 0) / arr.length;
    }

    setHeightSet([[0, 0, Math.min(5 * scale * avg(bass), 50), Math.min(5 * scale * avg(mid), 50), Math.min(15 * scale * avg(treble), 50), 0, 0]]);
  });

  const stopRecording = async () => {
    console.log('stop recording');
    // The recording will be available on `audioRecorder.uri`.
    await audioRecorder.stop();
    setAudioUri(audioRecorder.uri || '');
    console.log(audioRecorder.uri);
  };

  const auth = getAuth();
  const user = auth.currentUser;

  if (!user) {
    throw new Error("User not signed in");
  }

  //test api call
  useEffect(() => {
    console.log('calling get upload signed url');

    const getUploadUrl = async () => {
      const idToken = await user.getIdToken();
      console.log(idToken);

      const response = await fetch("https://tapework-gateway-6sddqqy7.uc.gateway.dev/get-upload-url", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ fileName: "example.wav" })
      });
      return response;
    }

    getUploadUrl()
      .then(response => console.log(response))
      .catch(error => console.error(error));

  }, []);

  useEffect(() => {
    (async () => {
      const status = await AudioModule.requestRecordingPermissionsAsync();
      if (!status.granted) {
        alert('Permission to access microphone was denied');
      }

      setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
      });
    })();
  }, []);

  const mockWaveform = Array.from({ length: 300 }, (_, i) =>
    Math.sin(i / 10) * Math.random()
  );

  const [curAudio, setCurAudio] = useState('');
  const [playing, setPlaying] = useState(false);
  const [heightSet, setHeightSet] = useState([[0, 0, 0, 0, 0, 0, 0]]);
  const [duration, setDuration] = useState<number>(30000); // default 30s
  const [selectedFeed, setSelectedFeed] = useState('discover')
  const router = useRouter();

  useEffect(() => {
    if (playing)
      playMusic();
    else
      stopMusic();
  }, [playing])

  const playMusic = () => {
    // setHeightSet([[0, 0, 15, 25, 20, 0, 0], [0, 0, 5, 5, 9, 0, 0], [0, 0, 5, 3, 2, 0, 0], [0, 0, 3, 14, 5, 0, 0], [0, 0, 22, 12, 20, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 15, 5, 9, 0, 0], [0, 0, 22, 11, 20, 0, 0], [0, 0, 3, 17, 5, 0, 0], [0, 0, 5, 12, 9, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 5, 5, 9, 0, 0], [0, 0, 5, 3, 2, 0, 0], [0, 0, 3, 14, 5, 0, 0], [0, 0, 22, 12, 20, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 15, 5, 9, 0, 0], [0, 0, 22, 11, 20, 0, 0], [0, 0, 3, 17, 5, 0, 0], [0, 0, 5, 12, 9, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 5, 5, 9, 0, 0], [0, 0, 5, 3, 2, 0, 0], [0, 0, 3, 14, 5, 0, 0], [0, 0, 22, 12, 20, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 15, 5, 9, 0, 0], [0, 0, 22, 11, 20, 0, 0], [0, 0, 3, 17, 5, 0, 0], [0, 0, 5, 12, 9, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 5, 5, 9, 0, 0], [0, 0, 5, 3, 2, 0, 0], [0, 0, 3, 14, 5, 0, 0], [0, 0, 22, 12, 20, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 15, 5, 9, 0, 0], [0, 0, 22, 11, 20, 0, 0], [0, 0, 3, 17, 5, 0, 0], [0, 0, 5, 12, 9, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 5, 5, 9, 0, 0], [0, 0, 5, 3, 2, 0, 0], [0, 0, 3, 14, 5, 0, 0], [0, 0, 22, 12, 20, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 15, 5, 9, 0, 0], [0, 0, 22, 11, 20, 0, 0], [0, 0, 3, 17, 5, 0, 0], [0, 0, 5, 12, 9, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 5, 5, 9, 0, 0], [0, 0, 5, 3, 2, 0, 0], [0, 0, 3, 14, 5, 0, 0], [0, 0, 22, 12, 20, 0, 0],
    // [0, 0, 15, 25, 20, 0, 0], [0, 0, 15, 5, 9, 0, 0], [0, 0, 22, 11, 20, 0, 0], [0, 0, 3, 17, 5, 0, 0], [0, 0, 5, 12, 9, 0, 0]]);
    player.seekTo(0);
    player.play();
  }

  const stopMusic = () => {
    setHeightSet([[0, 0, 0, 0, 0, 0, 0]]);
    player.pause();
  }

  const { width } = Dimensions.get("window");
  const height = 100;

  const waveCount = 7; // number of full crests
  const pointsPerWave = 40; // number of points per crest
  const waveLength = 60;
  const waveClipCount = waveCount + 1;
  const waveClipWidth = waveLength * waveClipCount;
  const totalPoints = pointsPerWave * waveClipCount;

  // Precompute x positions and base sine values
  const xPositions = Array.from({ length: totalPoints }, (_, i) =>
    (i / totalPoints) * waveClipWidth
  );
  const yBase = Array.from({ length: totalPoints }, (_, i) =>
    Math.sin((i / pointsPerWave) * 2 * Math.PI)
  );

  // 1. Shared value per crest
  const crestProgress = Array.from({ length: waveCount }, () =>
    useSharedValue(0)
  );

  // 2. Animate each crest independently
  useEffect(() => {
    crestProgress.forEach((progress, i) => {
      const sequence = heightSet.map(h => h[i]);
      // Animate through all values smoothly
      progress.value =
        withSequence(
          ...sequence.map(val =>
            withTiming(val, { duration: 100, easing: Easing.linear })
          )
        )
    });

  }, [heightSet]);

  const wavePath = useDerivedValue(() => {
    const path = Skia.Path.Make();
    const midY = height / 2;
    const yValues = [];

    for (let i = 0; i < totalPoints; i++) {
      const crestIndex = Math.floor((i % (pointsPerWave * waveCount)) / pointsPerWave);
      const nextCrestIndex = Math.min(crestIndex + 1, waveCount - 1);

      // Local position in current crest (0 → 1)
      const t = (i % pointsPerWave) / pointsPerWave;

      // Smooth interpolation of amplitude
      const amplitude =
        crestProgress[crestIndex].value * (1 - t) +
        crestProgress[nextCrestIndex].value * t;

      const y = midY + yBase[i] * amplitude;

      yValues.push(y);
    }

    //offset here bc its a little off center horizontally
    for (let i = 0; i < totalPoints; i++) {
      const x = xPositions[i];
      const offset = 310;
      const y = yValues[(i + offset) % totalPoints];
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }

    return path;
  }, [...crestProgress]);

  return (
    <View style={styles.container}>
      <View style={styles.topSection}>
        <View style={styles.options}>
          <TouchableOpacity onPress={() => setSelectedFeed('discover')}>
            {selectedFeed == 'discover' ? (<BoldText style={styles.optionName}>Discover</BoldText>) :
              (<Text style={styles.optionName}>Discover</Text>)}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setSelectedFeed('local')}>
            {selectedFeed == 'local' ? (<BoldText style={styles.optionName}>Local</BoldText>) :
              (<Text style={styles.optionName}>Local</Text>)}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setSelectedFeed('feed')}>
            {selectedFeed == 'feed' ? (<BoldText style={styles.optionName}>Feed</BoldText>) :
              (<Text style={styles.optionName}>Feed</Text>)}
          </TouchableOpacity>
        </View>
        <TouchableOpacity>
          <Ionicons name="settings" size={35} color={textColor} />
        </TouchableOpacity>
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
        <TouchableOpacity>
          <BoldText style={styles.songName}>I Gotta Feeling</BoldText>
          <Text style={styles.artistName}>Black Eyed Peas</Text>
        </TouchableOpacity>
        <View style={styles.bottomSection}>
          <Canvas style={{ width, height, marginBottom: 40 }}>
            <Path
              path={wavePath}
              strokeWidth={7}
              style={'stroke'}
              color={textColor}
            />
          </Canvas>
          {/* <Animated.View
        style={{ width: 100, height: 100, backgroundColor: 'green', opacity }}
      /> */}
          <View style={styles.controls}>
            <TouchableOpacity onPress={recorderState.isRecording ? stopRecording : record}>
              {recorderState.isRecording ? <StopRecord height={30} color={textColor} /> : <Record height={30} color={textColor} />}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setPlaying(!playing)}>
              {playing ? (<Pause height={30} color={textColor} />) : (<Play height={30} color={textColor} />)}
            </TouchableOpacity>
            <TouchableOpacity>
              <Rewind height={30} color={textColor} />
            </TouchableOpacity>
            <TouchableOpacity>
              <Forward height={30} color={textColor} />
            </TouchableOpacity>
            <TouchableOpacity>
              <Plus height={30} color={textColor} />
            </TouchableOpacity>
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
    width: '50%',
    marginBottom: 10,
  },
  songName: {
    color: textColor,
    fontSize: 32,
    fontWeight: '500',
    marginBottom: 12,
    letterSpacing: 0.5,
    textAlign: 'center',
    maxWidth: '90%', // keep it from overflowing horizontally
  },
  artistName: {
    color: textColor,
    fontSize: 24,
    fontWeight: '400',
    marginBottom: 20,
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
