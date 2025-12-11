import Ionicons from '@expo/vector-icons/Ionicons';
import {
  requestRecordingPermissionsAsync,
  useAudioPlayer,
  useAudioSampleListener
} from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import { useRouter } from 'expo-router';
import FFT from 'fft.js';
import { getAuth } from "firebase/auth";
import { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import {
  Easing,
  useSharedValue,
  withTiming
} from "react-native-reanimated";
import { scheduleOnRN } from 'react-native-worklets';
import { useAccentColor } from '../components/ColorContext';
import Header from '../components/header';
import { ClipDetails } from '../components/mixtape/mixtape';
import PlayerControls from '../components/playerControls';
import TapeFeed from '../components/tapeFeed';
import { BoldText } from '../components/text';

export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const scale = .5;//Platform.OS === 'android' ? .5 : 1;

export default function Player() {
  const player = useAudioPlayer('');
  const nextPageAnimationValue = useSharedValue(0);
  const { textColor } = useAccentColor();
  const [playing, setPlaying] = useState(false);
  const [clips, setClips] = useState([{ streamUrl: '', title: '', artistName: '', artistId: '', artUri: '', id: '' }]);

  //mock data
  // const clipDataList = [{
  //   title: clips[0].title,
  //   artistName: clips[0].artistName,
  //   artistId: clips[0].artistId,
  //   artUri: clips[0].artUri
  // },
  // {
  //   title: 'Feel it still',
  //   artistName: 'artist 1',
  //   artistId: '',
  //   artUri: clip.artUri
  // }, {
  //   title: 'Do i wanna know',
  //   artistName: 'artist 2',
  //   artistId: '',
  //   artUri: clip.artUri
  // }, {
  //   title: 'Another song title',
  //   artistName: 'artist 3',
  //   artistId: '',
  //   // artUri: clip.artUri
  // }, {
  //   title: 'Band Session 11/14',
  //   artistName: 'artist 4',
  //   artistId: '',
  //   // artUri: clip.artUri
  // }, {
  //   title: 'Another song title',
  //   artistName: 'artist 3',
  //   artistId: '',
  //   // artUri: clip.artUri
  // }, {
  //   title: 'Band Session 11/14',
  //   artistName: 'artist 4',
  //   artistId: '',
  //   // artUri: clip.artUri
  // }, {
  //   title: 'Band Session 11/14',
  //   artistName: 'artist 4',
  //   artistId: '',
  //   // artUri: clip.artUri
  // },
  // ]

  const [menuOpen, setMenuOpen] = useState(false);
  const [visualizerHeights, setVisualizerHeights] = useState([0, 0, 0, 0, 0, 0, 0]);
  const [selectedFeed, setSelectedFeed] = useState('discover');
  const router = useRouter();
  const { accentColor, updateAccentColor } = useAccentColor();
  const [currentlySelectedClip, setCurrrentlySelectedClip] = useState<ClipDetails>(clips[0]);

  const auth = getAuth();
  const user = auth.currentUser;


  if (!user) {
    throw new Error("User not signed in");
  }

  //we can refactor the audio player stuff to be in its own class 
  useAudioSampleListener(player, (sample) => {
    // Use sample.channels array for audio visualization

    if (player.playing) {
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

      setVisualizerHeights([0, 0, Math.min(5 * scale * avg(bass), 30), Math.min(5 * scale * avg(mid), 30), Math.min(15 * scale * avg(treble), 30), 0, 0]);
    }
  });

  const navigateToNewPage = async (page: string, props) => {
    const navigateAction = () => {

    };
    nextPageAnimationValue.value = withTiming(0, { duration: 500, easing: Easing.cubic }, () => {
      scheduleOnRN(navigateAction);
    });
  }

  const download = async (url: string) => {
    const localDirectory = new Directory(Paths.cache, `clips/${Date.now()}`);

    if (!localDirectory.exists) {
      localDirectory.create();
    }

    const result = await File.downloadFileAsync(url, localDirectory);
    return result.uri//new URL(result.uri).pathname;
  };

  const getRandomClipUrl = async () => {
    const idToken = await user.getIdToken();
    // console.log(idToken);

    console.log('STArtinGF REQUEST FOR RANDOM CLIP')

    const response = await fetch("https://tapework-6sddqqy7.uc.gateway.dev/get-random-clip-url", {
      method: "GET",
      headers: {
        "Authorization": `Bearer ${idToken}`,
      },
    });
    const responseData = await response.json();

    console.log('ENDING REQUEST FOR RANDOM CLIP')

    console.log(responseData);

    setClips(responseData.clipData.map(clip => ({ ...clip, artUri: clip.imageUrl })));
    console.log(responseData.streamUrl);
    const localUri = await download(responseData.streamUrl);
    console.log('local uri: ' + new URL(localUri).pathname);

    // NativeAudioInterfaceModule.playAudioInSync([new URL(localUri).pathname]);
    // player.replace(localUri);
  }

  useEffect(() => {
    console.log(clips);
    updateAccentColor(clips[0].artUri);
  }, [clips])

  //test api call
  useEffect(() => {
    getRandomClipUrl();
    requestRecordingPermissionsAsync();
  }, []);

  useEffect(() => {
    if (playing)
      playMusic();
    else
      stopMusic();
  }, [playing])

  const playMusic = () => {
    player.seekTo(0);
    player.play();
  }

  const stopMusic = () => {
    player.pause();
    setVisualizerHeights([0, 0, 0, 0, 0, 0, 0]);
  }

  const headerLeft =
    <TouchableOpacity onPress={() => setMenuOpen(true)} >
      <Ionicons name="chevron-down" size={16} color={textColor} style={{ padding: 6, borderRadius: 6 }} />
    </TouchableOpacity>

  const headerCenter =
    (<TouchableOpacity onPress={() => setSelectedFeed('discover')} style={{ flexDirection: 'row', alignItems: 'center' }}>
      <BoldText style={{ ...styles.optionName, fontSize: 16, color: textColor }}>Feed</BoldText>
      {/* <Ionicons name="chevron-down-outline" size={35} color={'white'} style={{ ...styles.optionName, marginTop: 2 }} /> */}
    </TouchableOpacity>)

  const headerRight =
    <TouchableOpacity onPress={() => setMenuOpen(true)} >
      <Ionicons name="search-outline" size={16} color={textColor} style={{ padding: 6, borderRadius: 6 }} />
    </TouchableOpacity>

  // console.log('art uri: ' + clipDataList[0].artUri);

  return (
    <View style={styles.container}>
      <Header
        leftContent={headerLeft}
        rightContent={headerRight}
        centerContent={headerCenter}
      />
      <TapeFeed
        clipDetailsList={clips}
        isPlaying={playing}
        onClick={(clip: ClipDetails) => router.navigate({
          pathname: `/pages/artist`, params: { artistId: clip.artistId }
        })}
        onCurrentlyPlayingChanged={(clip: ClipDetails) => {
          console.log('updating selected clip');
          setCurrrentlySelectedClip(clip)
        }}
      />

      <PlayerControls
        onAdd={() => { }}
        onPlayChange={() =>
          setPlaying(!playing)}
        isPlaying={playing}
        onNext={getRandomClipUrl}
        onPrev={() => { }}
        onRecord={() => router.navigate({
          pathname: `/pages/recorder`, params: { clipIds: clips.map((clip) => clip.id) }
        })}
        style={{ marginBottom: 50 }}
        isRecording={false}
        heights={visualizerHeights}
        currentTime={player.currentTime}
        duration={player.duration}
        player={player}
        clip={clips[0]}
      />
    </View>
  );

}

const styles = StyleSheet.create({
  container: {
    flex: 1, // This ensures the View takes up the entire screen
    justifyContent: 'space-between', // Centers content vertically
    alignItems: 'center', // Centers content horizontally
  },
  optionName: {
    marginBottom: 20,
    letterSpacing: 0.5,
    padding: 6,
    borderRadius: 6,
    textAlign: 'center',
    maxWidth: '90%', // keep it from overflowing horizontally
    // backgroundColor: 'rgba(20,20,20,1)',
    // borderRadius: 5,
    // padding: 5
  },
});
