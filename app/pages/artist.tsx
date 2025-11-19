import { ScrollView, StyleSheet, TouchableOpacity } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';
import {
    useAudioPlayer,
    useAudioSampleListener
} from 'expo-audio';
import { useFocusEffect, useRouter } from 'expo-router';
import FFT from 'fft.js';
import { getAuth } from "firebase/auth";
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, {
    Easing,
    useAnimatedStyle,
    useSharedValue,
    withTiming
} from "react-native-reanimated";
import { scheduleOnRN } from 'react-native-worklets';
import Forward from '../../assets/svg/forward.svg';
import Pause from '../../assets/svg/pause.svg';
import Play from '../../assets/svg/play.svg';
import Plus from '../../assets/svg/plus.svg';
import Record from '../../assets/svg/record.svg';
import Rewind from '../../assets/svg/rewind.svg';
import DotGrid from '../components/dotGrid';
import { BoldText, Text } from '../components/text';
import Visualizer from '../components/visualizer';
import { primaryColor, textColor } from '../constants';


export interface RecorderProps {
    updateRecording: Function
}

//we should let ppl pick the background color and auto change textColor based on which color they pick
const recorderColor = '#e4501e' //default: #ff3131
export const FFT_SIZE = 512;
export const GROUP_QUANTITY = 32;
export const PLAYER_WIDTH = 250;
const scale = 1;

//designing a transition system for the animations
//we should split by top section and bottom section the line in the middle should seem like its never moving
//always slide out to the left and right to go in to new screen, i guess we can just do an on mount animation
//and then before we navigate out we do an animation. How do we make sure it resets? i think dont use the back button?


export default function Player(props) {

    const player = useAudioPlayer(require('../../assets/guitar.mp3'));
    const nextPageAnimationValue = useSharedValue(0);
    const [playing, setPlaying] = useState(false);
    const [artistName, setArtistName] = useState('Terry')
    const [visualizerHeights, setVisualizerHeights] = useState([0, 0, 0, 0, 0, 0, 0]);
    const [selectedFeed, setSelectedFeed] = useState('discover')
    const router = useRouter();

    const auth = getAuth();
    const user = auth.currentUser;

    console.log('props');
    console.log(props);

    if (!user) {
        throw new Error("User not signed in");
    }

    useFocusEffect(useCallback(() => {
        nextPageAnimationValue.value = 0;
        requestAnimationFrame(() => {
            nextPageAnimationValue.value = withTiming(0, { duration: 500, easing: Easing.cubic });
        });
    }, []));

    const animatedStyleOptions = useAnimatedStyle(() => ({
        ...styles.topSection,
        transform: [{ translateX: nextPageAnimationValue.value }],
        marginTop: 100,
    }));

    const animatedStyleSong = useAnimatedStyle(() => ({
        width: 300,
        alignItems: 'flex-start',
        backgroundColor: primaryColor,
        marginBottom: -30,
        transform: [{ translateX: nextPageAnimationValue.value }],
    }));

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

        setVisualizerHeights([0, 0, Math.min(5 * scale * avg(bass), 50), Math.min(5 * scale * avg(mid), 50), Math.min(15 * scale * avg(treble), 50), 0, 0]);
    });

    const navigateToNewPage = async (page: string) => {
        const navigateAction = () => {
            router.navigate(`/pages/${page}`);
        };
        nextPageAnimationValue.value = withTiming(0, { duration: 500, easing: Easing.cubic }, () => {
            scheduleOnRN(navigateAction);
        });
    }

    //test api call
    useEffect(() => {
        console.log('calling get upload signed url');

        if (user) {
            const getClips = async () => {
                const idToken = await user.getIdToken();
                console.log(props.artistId);
                console.log(`https://tapework-6sddqqy7.uc.gateway.dev/get-artist-clips?artistId=${encodeURIComponent(props.artistId)}`);

                const response = await fetch(`https://tapework-6sddqqy7.uc.gateway.dev/get-artist-clips?artistId=${encodeURIComponent(props.artistId)}`, {
                    method: "GET",
                    headers: {
                        "Authorization": `Bearer ${idToken}`,
                    },
                });
                console.log(response);
                const responseData = await response.json();
                console.log(responseData);
                // player.replace(responseData.streamUrl);
            }

            getClips()
                .then(response => console.log(response))
                .catch(error => console.error(error));
        }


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
        setVisualizerHeights([0, 0, 0, 0, 0, 0, 0]);
        player.pause();
    }


    return (
        <View style={styles.container}>
            <DotGrid />
            <Animated.View style={animatedStyleOptions}>
                <TouchableOpacity onPress={() => {
                    router.navigate('/pages/player');
                }} >
                    <Ionicons name="caret-back-outline" size={25} color={textColor} />
                </TouchableOpacity>
                <BoldText style={styles.artistPageName}>{artistName}</BoldText>
                <TouchableOpacity onPress={() => { }} >
                    <Ionicons name="add-outline" size={25} color={textColor} />
                </TouchableOpacity>
            </Animated.View>
            <View style={{ ...styles.options, }}>
                <ScrollView
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ flexGrow: 1, gap: 10 }}
                    showsVerticalScrollIndicator={false}
                >
                    <View style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingTop: 10,
                    }}>
                        <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >Where Is The Love</Text>
                        {/* <Ionicons name="ellipsis-horizontal-outline" size={22} color={textColor} /> */}
                    </View>
                    <View style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingTop: 10,
                    }}>
                        <BoldText style={{ ...styles.artistPageSongName, color: textColor, padding: 5, borderLeftWidth: 5,borderColor: '#31a7a6' }} numberOfLines={1} ellipsizeMode="tail" >Just the two of us</BoldText>
                        {/* <Ionicons name="ellipsis-horizontal-outline" size={22} color={textColor} /> */}
                    </View>
                    <View style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingTop: 10,
                    }}>
                        <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >Meet Me Halfway</Text>
                        {/* <Ionicons name="ellipsis-horizontal-outline" size={22} color={textColor} /> */}
                    </View>
                    <View style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingTop: 10,
                    }}>
                        <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >My Humps</Text>
                        {/* <Ionicons name="ellipsis-horizontal-outline" size={22} color={textColor} /> */}
                    </View>
                    <View style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingTop: 10,
                    }}>
                        <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >Imma Be</Text>
                        {/* <Ionicons name="ellipsis-horizontal-outline" size={22} color={textColor} /> */}
                    </View>
                    <View style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingTop: 10,
                    }}>
                        <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >Let's Get It Started</Text>
                        {/* <Ionicons name="ellipsis-horizontal-outline" size={22} color={textColor} /> */}
                    </View>
                    <View style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingTop: 10,
                    }}>
                        <Text style={styles.artistPageSongName} numberOfLines={1} ellipsizeMode="tail" >Boom Boom Pow</Text>
                        {/* <Ionicons name="ellipsis-horizontal-outline" size={22} color={textColor} /> */}
                    </View>
                </ScrollView>
            </View>
            <View style={styles.bottomContainer}>
                <Animated.View style={animatedStyleSong}>
                    <TouchableOpacity onPress={() => navigateToNewPage('artist')}>
                        <BoldText style={styles.songName}>Feel It Still</BoldText>
                        <Text style={styles.artistName}>Terry</Text>
                    </TouchableOpacity>
                </Animated.View>
                <View style={styles.bottomSection}>
                    <Visualizer style={{ marginBottom: 20 }} heights={visualizerHeights} duration={player.duration} currentTime={player.currentTime} />
                    <Animated.View style={styles.controls}>
                        <TouchableOpacity onPress={() => navigateToNewPage('recorder')}>
                            <Record height={30} color={recorderColor}></Record>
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
    artistPageName: {
        color: textColor,
        fontFamily: 'Quicksand_600SemiBold',
        padding: 0,
        fontSize: 20,
        fontWeight: '500',
        textAlign: 'center',
        width: '75%'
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
        backgroundColor: primaryColor,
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
        alignItems: 'flex-start', // Centers content horizontally
        flexDirection: 'row',
        justifyContent: 'space-between',
        height: '27%',
        width: '75%',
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
        textAlign: 'left',
        maxWidth: '90%', // keep it from overflowing horizontally
        paddingTop: 70,
    },
    artistName: {
        color: textColor,
        fontSize: 20,
        fontWeight: '400',
        letterSpacing: 0.5,
        textAlign: 'left',
        maxWidth: '90%', // keep it from overflowing horizontally
    },
    optionName: {
        color: textColor,
        fontSize: 20,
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
