import { Platform, StyleSheet, TextInput, TouchableOpacity } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';
import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
  useAudioRecorderState,
  useAudioSampleListener
} from 'expo-audio';
import { File } from 'expo-file-system';
import { useRouter } from 'expo-router';
import { fetch } from 'expo/fetch';
import FFT from 'fft.js';
import { getAuth } from "firebase/auth";
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue
} from "react-native-reanimated";
import Forward from '../../assets/svg/forward.svg';
import Pause from '../../assets/svg/pause.svg';
import Play from '../../assets/svg/play.svg';
import Plus from '../../assets/svg/plus.svg';
import Record from '../../assets/svg/record.svg';
import StopRecord from '../../assets/svg/record_stop.svg';
import Rewind from '../../assets/svg/rewind.svg';
import { useAccentColor } from '../components/ColorContext';
import { Text } from '../components/text';
import Visualizer from '../components/visualizer';
import { getLuminance, primaryColor, textColor } from '../constants';

export interface RecorderProps {
  updateRecording: Function
}

//we should let ppl pick the background color and auto change textColor based on which color they pick
const recorderColor = '#e4501e' //default: #ff3131
export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const scale = Platform.OS === 'android' ? .5 : 1;

export default function Player() {

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recordingName, setRecordingName] = useState<string>('New recording');
  const [audioUri, setAudioUri] = useState('');
  const [uploadUrl, setUploadUrl] = useState<string>();
  const recorderState = useAudioRecorderState(audioRecorder);
  const player = useAudioPlayer('');
  const nextPageAnimationValue = useSharedValue(0);
  const { accentColor } = useAccentColor();
  const [controlColor, setControlColor] = useState(primaryColor);


  useEffect(() => {
    setControlColor(getLuminance(accentColor) > 200 ? primaryColor : 'white');
  }, [accentColor]);

  const record = async () => {
    console.log('starting to record');
    await audioRecorder.prepareToRecordAsync({ isMeteringEnabled: true, ...RecordingPresets.HIGH_QUALITY });
    audioRecorder.record();
  };

  const animatedStyleOptions = useAnimatedStyle(() => ({
    ...styles.topSection,
    transform: [{ translateX: nextPageAnimationValue.value }],
    marginTop: 100,
  }));

  const animatedStyleSong = useAnimatedStyle(() => ({
    width: 300,
    alignItems: 'flex-start',
    transform: [{ translateX: nextPageAnimationValue.value }],
  }));

  let i = 0;

  useAudioSampleListener(player, (sample) => {
    // Use sample.channels array for audio visualization

    const frames = sample.channels[0].frames;
    console.log(frames);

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

    i += 1;
  });

  useEffect(() => {

    if (recorderState.metering) {
      console.log(recorderState.metering);
      const level = Math.max(-50, recorderState.metering);
      // Convert to 0–1 range
      const normalized = (level + 50) / 50;

      setHeightSet([[0, 0, 0, normalized * 50, 0, 0, 0]]);
    }

  }, [recorderState.metering]);

  // useFocusEffect(useCallback(() => {
  //   nextPageAnimationValue.value = 400;
  //   requestAnimationFrame(() => {
  //     nextPageAnimationValue.value = withTiming(0, { duration: 500, easing: Easing.cubic });
  //   });
  // }, []));


  const stopRecording = async () => {
    console.log('stop recording');
    // The recording will be available on `audioRecorder.uri`.
    await audioRecorder.stop();
    console.log(audioRecorder.uri);
    player.replace(audioRecorder.uri);

    if (audioRecorder.uri) {
      setAudioUri(audioRecorder.uri);
    }
    setHeightSet([[0, 0, 0, 0, 0, 0, 0]]);
  };

  const auth = getAuth();
  const user = auth.currentUser;

  if (!user) {
    throw new Error("User not signed in");
  }

  //test api call
  useEffect(() => {
    console.log('calling get upload signed url');
    record();

  }, []);

  useEffect(() => {
    (async () => {
      console.log('requesting perm');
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
    console.log('about to seek');
    // player.seekTo(0);
    console.log('starting to play');
    player.play();
    console.log('finshed starting');
  }

  const stopMusic = () => {
    setHeightSet([[0, 0, 0, 0, 0, 0, 0]]);
    console.log('starting pause');
    player.seekTo(0);
    player.pause();
    console.log('finished pause');
  }

  const onSave = async () => {
    console.log('clicking save');
    const file = new File(audioUri);

    const getUploadUrl = async () => {
      const idToken = await user.getIdToken();
      console.log(idToken);

      const response = await fetch("https://tapework-6sddqqy7.uc.gateway.dev/get-upload-url", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ fileName: `${recordingName}.m4a` })
      });
      return response;
    }

    getUploadUrl()
      .then(async response => {
        const data = await response.json(); // <-- Parse the JSON body
        console.log("Upload URL:", data.uploadUrl);

        try {
          if (!data.uploadUrl) {
            throw new Error('no upload url');
          }

          const response = await fetch(data.uploadUrl, {
            method: 'PUT',
            body: file.readableStream(),
            headers: {
              "content-type": 'application/octet-stream',
            },
          });
          router.navigate('/pages/player');

        } catch (error) {
          console.log(error);
        }
      })
      .catch(error => console.error(error));
  }

  return (
    <View style={styles.container}>
      {/* <DotGrid /> */}
      <Animated.View style={animatedStyleOptions}>
        <TouchableOpacity onPress={() => {
          router.navigate('/pages/player');
        }}>
          <Ionicons name="caret-back-outline" size={25} color={textColor} />
        </TouchableOpacity>
        <TouchableOpacity onPress={async () => await onSave()}>
          <Text style={styles.optionName}>Save</Text>
        </TouchableOpacity>
      </Animated.View>

      <View style={styles.bottomContainer}>
        <Animated.View style={animatedStyleSong}>
          <TextInput style={styles.songName} onChangeText={text => setRecordingName(text)} value={recordingName} ></TextInput>
          <Text style={styles.artistName}>Terry</Text>
        </Animated.View>
        <View style={styles.bottomSection}>
          <Visualizer style={{ marginBottom: 20 }} heights={heightSet[0]} duration={player.duration > 0 ? player.duration : -1} currentTime={player.currentTime}/>
          <View style={styles.controls}>
            <TouchableOpacity onPress={recorderState.isRecording ? stopRecording : record}>
              {recorderState.isRecording ? <StopRecord height={30} color={recorderColor} /> : <Record height={30} color={recorderColor} />}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setPlaying(!playing)}>
              {playing ? (<Pause height={30} color={controlColor} />) : (<Play height={30} color={controlColor} />)}
            </TouchableOpacity>
            <TouchableOpacity disabled={true} style={{ opacity: 0.5 }}>
              <Rewind height={30} color={controlColor} />
            </TouchableOpacity>
            <TouchableOpacity disabled={true} style={{ opacity: 0.5 }}>
              <Forward height={30} color={controlColor} />
            </TouchableOpacity>
            <TouchableOpacity disabled={true} style={{ opacity: 0.5 }}>
              <Plus height={30} color={controlColor} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );

}

const styles = StyleSheet.create({
  container: {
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
    marginBottom: 30,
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
    fontSize: 28,
    fontWeight: '500',
    marginBottom: 12,
    letterSpacing: 0.5,
    textAlign: 'left',
    maxWidth: '90%', // keep it from overflowing horizontally
    fontFamily: 'Quicksand_600SemiBold',
  },
  artistName: {
    color: textColor,
    fontSize: 20,
    fontWeight: '400',
    marginBottom: -30,
    letterSpacing: 0.5,
    textAlign: 'left',
    maxWidth: '90%', // keep it from overflowing horizontally
  },
  optionName: {
    color: textColor,
    fontSize: 20,
    marginBottom: 20,
    textAlign: 'center',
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
