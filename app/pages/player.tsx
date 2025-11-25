import Ionicons from '@expo/vector-icons/Ionicons';
import Color from 'color';
import {
  requestRecordingPermissionsAsync,
  useAudioPlayer,
  useAudioSampleListener
} from 'expo-audio';
import { useRouter } from 'expo-router';
import FFT from 'fft.js';
import { getAuth } from "firebase/auth";
import { useEffect, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming
} from "react-native-reanimated";
import { scheduleOnRN } from 'react-native-worklets';
import { useAccentColor } from '../components/ColorContext';
import DotGrid from '../components/dotGrid';
import MixtapeArt from '../components/mixtape';
import SongProgressBar from '../components/progressBar';
import SpinningReels from '../components/reel';
import { BoldText, Text } from '../components/text';
import Visualizer from '../components/visualizer';
import { getLuminance, primaryColor, textColor } from '../constants';
// /Users/terryroy/Documents/tapework/tapework_web/assets/svg/vizualizer_left_tape.svg

export interface RecorderProps {
  updateRecording: Function
}

//we should let ppl pick the background color and auto change textColor based on which color they pick
const recorderColor = Color('red').desaturate(.3).hex(); //default: #ff3131
export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const scale = .5;//Platform.OS === 'android' ? .5 : 1;

//designing a transition system for the animations
//we should split by top section and bottom section the line in the middle should seem like its never moving
//always slide out to the left and right to go in to new screen, i guess we can just do an on mount animation
//and then before we navigate out we do an animation. How do we make sure it resets? i think dont use the back button?

interface ClipState {
  streamUrl: string;
  title: string;
  artistName: string;
}

export const addAlpha = (color: string, alpha: number): string => {
  // Clamp alpha between 0 and 1
  alpha = Math.max(0, Math.min(1, alpha));

  // Handle hex format (#RGB or #RRGGBB)
  if (color.startsWith('#')) {
    let hex = color.replace('#', '');

    // Convert 3-digit hex to 6-digit
    if (hex.length === 3) {
      hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    }

    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);

    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  // Handle rgb() or rgba() format
  if (color.startsWith('rgb')) {
    const match = color.match(/\d+(\.\d+)?/g);
    if (match && match.length >= 3) {
      const r = match[0];
      const g = match[1];
      const b = match[2];
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }

  // Handle named colors (basic fallback - convert to rgba)
  // For production, you might want a more comprehensive color name map
  const namedColors: { [key: string]: string } = {
    'white': 'rgba(255, 255, 255,',
    'black': 'rgba(0, 0, 0,',
    'red': 'rgba(255, 0, 0,',
    'green': 'rgba(0, 255, 0,',
    'blue': 'rgba(0, 0, 255,',
    // Add more as needed
  };

  const lowerColor = color.toLowerCase();
  if (namedColors[lowerColor]) {
    return `${namedColors[lowerColor]} ${alpha})`;
  }

  // Fallback: return as-is (shouldn't happen with valid colors)
  console.warn(`Unable to parse color: ${color}`);
  return color;
};

export default function Player() {
  const player = useAudioPlayer('');
  const nextPageAnimationValue = useSharedValue(0);
  const [playing, setPlaying] = useState(false);
  const [clip, setClip] = useState({ streamUrl: '', title: '', artistName: '', artistId: '' });
  const [menuOpen, setMenuOpen] = useState(false);
  const [visualizerHeights, setVisualizerHeights] = useState([0, 0, 0, 0, 0, 0, 0]);
  const [magnitudes, setMagnitudes] = useState<Array<number>>([]);
  const [selectedFeed, setSelectedFeed] = useState('discover');
  const router = useRouter();
  const { accentColor, updateAccentColor } = useAccentColor();
  const [controlColor, setControlColor] = useState(primaryColor);
  const [curIndex, setCurIndex] = useState(0);

  const arturi1 = require('../../assets/images/art.jpg');
  const arturi2 = require('../../assets/images/art2.jpg');
  const arturi3 = require('../../assets/images/art3.jpg');

  const mixtapeArt = [arturi1, arturi2, arturi3, require('../../assets/images/art4.jpg'), require('../../assets/images/art5.jpg')];

  const auth = getAuth();
  const user = auth.currentUser;


  if (!user) {
    throw new Error("User not signed in");
  }

  // useFocusEffect(useCallback(() => {
  //   nextPageAnimationValue.value = 400;
  //   requestAnimationFrame(() => {
  //     nextPageAnimationValue.value = withTiming(0, { duration: 500, easing: Easing.cubic });
  //   });
  // }, []));

  const animatedStyleOptions = useAnimatedStyle(() => ({
    ...styles.topSection,
    transform: [{ translateX: nextPageAnimationValue.value }],
    marginTop: 0,
    paddingTop: 85,
    zIndex: 20,
    // backgroundColor: 'rgb(30,30,30)'
  }));

  const animatedStyleSong = useAnimatedStyle(() => ({
    width: '80%',
    alignItems: 'flex-start',
    zIndex: 20,
    marginBottom: 60,
    borderColor: 'white',
    // backgroundColor: 'black'
  }));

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

      console.log(magnitudes);
      setMagnitudes(magnitudes as number[]);

      setVisualizerHeights([0, 0, Math.min(5 * scale * avg(bass), 20), Math.min(5 * scale * avg(mid), 20), Math.min(15 * scale * avg(treble), 20), 0, 0]);
    }
  });

  useEffect(() => {
    setControlColor(getLuminance(accentColor) > 200 ? primaryColor : 'white');
  }, [accentColor]);

  const navigateToNewPage = async (page: string, props) => {
    const navigateAction = () => {
      router.navigate({
        pathname: `/pages/${page}`, params: props
      });
    };
    nextPageAnimationValue.value = withTiming(0, { duration: 500, easing: Easing.cubic }, () => {
      scheduleOnRN(navigateAction);
    });
  }

  const getRandomClipUrl = async () => {
    const idToken = await user.getIdToken();
    console.log(idToken);

    const response = await fetch("https://tapework-6sddqqy7.uc.gateway.dev/get-random-clip-url", {
      method: "GET",
      headers: {
        "Authorization": `Bearer ${idToken}`,
      },
    });
    console.log(response);
    const responseData = await response.json();
    setClip(responseData.clipData);
    console.log(responseData.streamUrl);
    player.replace(responseData.streamUrl);
    setCurIndex(curIndex + 1);
  }

  useEffect(() => {
    console.log(mixtapeArt[curIndex % mixtapeArt.length]);
    updateAccentColor(mixtapeArt[curIndex % mixtapeArt.length]);
  }, [curIndex])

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


  return (
    <View style={styles.container}>
      <DotGrid colors={[ addAlpha(accentColor, .5), "rgba(25,25,25,0)"]} rows={45} style={{ zIndex: 0 }} />
      <Animated.View style={animatedStyleOptions}>
        <View style={styles.options}>
          <TouchableOpacity onPress={() => setSelectedFeed('discover')}>
            {selectedFeed == 'discover' ? (<BoldText style={{ ...styles.optionName }}>Discover</BoldText>) :
              (<Text style={{ ...styles.optionName, marginLeft: 5, borderRadius: 5 }}>Discover</Text>)}
          </TouchableOpacity>
          {/* <TouchableOpacity onPress={() => setSelectedFeed('local')}>
            {selectedFeed == 'local' ? (<BoldText style={styles.optionName}>Local</BoldText>) :
              (<Text style={styles.optionName}>Local</Text>)}
          </TouchableOpacity> */}
          {/* <TouchableOpacity onPress={() => setSelectedFeed('feed')}>
            {selectedFeed == 'feed' ? (<BoldText style={{ ...styles.optionName, padding: 5, borderLeftWidth: 0, borderBottomWidth: 0, borderColor: 'white' }}>Feed</BoldText>) :
              (<Text style={{ ...styles.optionName, paddingLeft: 5 }}>Feed</Text>)}
          </TouchableOpacity> */}
        </View>
        <View style={{ flexDirection: 'column', gap: 25, marginRight: '10%' }}>
          <TouchableOpacity onPress={() => setMenuOpen(true)} >
            <Ionicons name="search-outline" size={25} color={'white'} style={{padding: 6, borderRadius: 6}} />
          </TouchableOpacity>
          {/* <TouchableOpacity onPress={() => setMenuOpen(true)} >
            <Ionicons name="person-circle-outline" size={25} color={textColor}  />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setMenuOpen(true)} >
            <Ionicons name="settings-outline" size={25} color={textColor}  />
          </TouchableOpacity> */}
        </View>

        {/* <TouchableOpacity onPress={() => {}}>
        <Ionicons name="search-outline" size={30} color={textColor} />
        </TouchableOpacity> */}
      </Animated.View>
      <View style={styles.bottomContainer}>
        <Animated.View style={animatedStyleSong}>
          <TouchableOpacity onPress={() => navigateToNewPage('artist', { artistId: clip.artistId })}>
            <BoldText style={styles.songName} numberOfLines={1}>{clip.title}</BoldText>
          </TouchableOpacity>
          <Text style={styles.artistName} numberOfLines={1}>{clip.artistName}</Text>
        </Animated.View>
        {/* <MixtapeArt
          widthPercentage={.65}
          grayscale={false}
          artUri={mixtapeArt[(curIndex + 2) % mixtapeArt.length]}
          style={{ marginBottom: 155, zIndex: 8, position: 'absolute' }}
        /> */}
        <MixtapeArt
          widthPercentage={.75}
          grayscale={false}
          artUri={mixtapeArt[(curIndex + 1) % mixtapeArt.length]}
          style={{ marginBottom: 270, zIndex: 9, position: 'absolute' }}
        />
        <MixtapeArt
          widthPercentage={.85}
          grayscale={false}
          artUri={mixtapeArt[curIndex % mixtapeArt.length]}
          style={{ marginBottom: 210, zIndex: 10, position: 'absolute' }}
        />
        <MixtapeArt
          widthPercentage={.65}
          grayscale={false}
          artUri={mixtapeArt[(curIndex + 2) % mixtapeArt.length]}
          style={{ marginBottom: 330, zIndex: 7, position: 'absolute' }}
        />
        {/* <MixtapeArt
          widthPercentage={.75}
          grayscale={false}
          artUri={mixtapeArt[(curIndex + 4) % mixtapeArt.length]}
          style={{ marginBottom: 190, zIndex: 9, position: 'absolute' }}
        /> */}
        <SpinningReels
          style={{ zIndex: 201, position: 'absolute' }}
          isPlaying={player.playing}
          reelSize={60}
          leftPosition={{ top: 240, left: 94 }}
          rightPosition={{ top: 240, right: 94 }}
        />
        <SongProgressBar
          progress={player.currentTime / player.duration} // 60% through the song
          onSeek={(position) => {
            player.seekTo(position * player.duration);
          }}
          trackColor={getLuminance(accentColor) > 200 ? 'rgba(40,40,40,.75)' : 'rgba(40,40,40,.75)'}
          progressColor={accentColor}
          thumbColor={accentColor}
          duration={player.duration > 0 ? player.duration : 0}
          currentTime={player.currentTime}
          style={{ zIndex: 100, width: '85%', position: 'absolute', marginBottom: 150 }}
        />
        {/* <EdgeVisualizer magnitudes={magnitudes} scale={3} color={accentColor}  /> */}

        <Ionicons name="ellipse" size={8} color={'white'} style={{ marginBottom: 701, marginLeft: 310, position: 'absolute', zIndex: 100}}/>
        <Ionicons name="ellipse" size={8} color={'white'} style={{ marginBottom: 701, marginRight: 310, position: 'absolute', zIndex: 100}}/>

        <Visualizer style={{ marginBottom: 640, zIndex: 30, position: 'absolute', width: '80%', }} heights={visualizerHeights} duration={player.duration} currentTime={player.currentTime} corners={true} />
        {/* <Visualizer style={{ marginBottom: 120, zIndex: 30, position: 'absolute', width: '80%' }} heights={visualizerHeights} duration={player.duration} currentTime={player.currentTime} corners={true} /> */}

        {/* <LeftTape style={{ marginBottom: 253, right: 250, zIndex: 30, position: 'absolute' }} width={100}></LeftTape>
        <RightTape style={{ marginBottom: 253, left: 250, position: 'absolute' }} width={100}></RightTape> */}

        {/* <Visualizer style={{ marginBottom: 101, zIndex: 30, position: 'absolute' }} heights={visualizerHeights} duration={player.duration} currentTime={player.currentTime} corners={false} /> */}

        <View style={{ ...styles.bottomSection, backgroundColor: primaryColor }}>
          {/* <DotGrid colors={["rgba(225, 225, 225, 0)", "rgb(225, 225, 225)"]} rows={20}  */}
          {/* style={{height: '100%', marginTop: 130}}/> */}
          <Animated.View style={styles.controls}>
            <TouchableOpacity onPress={() => navigateToNewPage('recorder', {})}>
              <View style={{ width: 42, height: 42, position: 'relative', alignItems: 'center', justifyContent: 'center' }}>
                {/* Bottom icon */}
                <Ionicons name="ellipse" size={42} color={accentColor} />
                {/* Top icon */}
                <Ionicons name="recording" size={24} color={accentColor} style={{ position: 'absolute'}} />
              </View>
            </TouchableOpacity>
            <TouchableOpacity>
              <Ionicons name="play-skip-back-circle" size={42} color={getLuminance(accentColor) > 400 ? 'rgba(20,20,20,.75)' : 'rgba(255,255,255,.75)'} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setPlaying(!playing)}>
              {playing ? (<Ionicons name="pause-circle" size={75} color={getLuminance(accentColor) > 400 ? 'rgba(20,20,20,.95)' : 'rgba(255,255,255,1)'} />) :
                (<Ionicons name="play-circle" size={75} color={getLuminance(accentColor) > 400 ? 'rgba(20,20,20,.95)' : 'rgba(255,255,255,1)'} />)}
            </TouchableOpacity>
            <TouchableOpacity onPress={getRandomClipUrl}>
              <Ionicons name="play-skip-forward-circle" size={42} color={getLuminance(accentColor) > 400 ? 'rgba(20,20,20,.75)' : 'rgba(255,255,255,.75)'} />
            </TouchableOpacity>
            <TouchableOpacity>
              <Ionicons name="add-circle" size={42} color={getLuminance(accentColor) > 400 ? 'rgba(20,20,20,.75)' : 'rgba(255,255,255,.75)'} />
            </TouchableOpacity>
          </Animated.View>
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
  bottomContainer: {
    flex: 1, // This ensures the View takes up the entire screen
    justifyContent: 'flex-end', // Centers content vertically
    alignItems: 'center', // Centers content horizontally
    width: '100%'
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
    alignItems: 'flex-start', // Centers content horizontally
    gap: 10,
    marginLeft: '10%',
  },
  topSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    // height: '20%',
    marginBottom: 30,
    // backgroundColor: 'rgb(40,40,40)'
  },
  bottomSection: {
    alignItems: 'center',
    justifyContent: 'center',
    // paddingBottom: 40, // Bottom spacing for safe area
    width: '100%',
    height: '25%',
  },
  cassette: {
    width: '50%',
    marginBottom: 10,
  },
  songName: {
    color: textColor,
    fontSize: 20,
    fontWeight: '500',
    textAlign: 'left',
    maxWidth: '90%', // keep it from overflowing horizontally
    // backgroundColor: 'yellow',
    borderRadius: 5,
  },
  artistName: {
    color: 'rgba(255,255,255,.8)',
    fontSize: 16,
    fontWeight: '400',
    textAlign: 'left',
    marginTop: 5,
    zIndex: 5,
    // backgroundColor: 'red',
  },
  optionName: {
    color: 'white',
    fontSize: 20,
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
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '85%',
    alignItems: 'center',
    zIndex: 50,
    marginBottom: 10
  },
  text: {
    color: 'white', // Sets the text color to white for contrast
    fontSize: 20,
  },
});
