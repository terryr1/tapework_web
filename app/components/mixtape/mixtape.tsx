import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import MixtapeArt from './mixtapeArt';
import { Reel } from './reel';


export type ClipDetails = {
    artistName: string,
    title: string,
    artUri: string,
    artistId: string,
    streamUri: string,
    enabled: boolean,
    id: string,
    // 0..1, full volume when missing. Saved into a song's mix; set by holding
    // a tile in the recorder and moving your finger up or down.
    volume?: number,
}

type Props = {
    style?: StyleProp<ViewStyle>;
    widthPercentage: number;
    clipDetailsList: ClipDetails[];
    onClick: Function;
    isPlaying: boolean;
    updateClip: Function;
    scrubbable?: boolean;
    // Recorder only: hold a tile and move up/down to set its volume
    adjustVolume?: boolean;
    // Feed: press and hold a tile to open that layer's artist
    onTileLongPress?: (index: number) => void;
};


export default function Mixtape(props: Props) {


    const reelSize = 90 * props.widthPercentage;

    return (
        <View style={styles.artWrapper}>
            <MixtapeArt
                widthPercentage={props.widthPercentage}
                grayscale={false}
                wave
                clipDetailsList={props.clipDetailsList}
                onArtClick={props.clipDetailsList.map((clip, index) => () => {
                    props.updateClip(index, {...clip, enabled: !clip.enabled});
                })}
                onArtLongPress={props.onTileLongPress}
                onVolumeChange={props.adjustVolume
                    ? (index, enabled, volume) => props.updateClip(index, { ...props.clipDetailsList[index], enabled, volume })
                    : undefined}
                style={{ zIndex: 10 }}
            />

            <View style={[
                styles.reelCentered,
                {
                    transform: [
                        { translateX: -reelSize / 2 },
                        { translateY: -reelSize / 2 },
                    ],
                }
            ]}>
                <Reel
                    size={reelSize}
                    isPlaying={props.isPlaying}
                    speed="left"
                    scrubbable={props.scrubbable ?? true}
                />
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    songContainer: {
        alignItems: 'flex-start',
        zIndex: 20,
    },

    artWrapper: {
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center',
    },

    reelCentered: {
        position: 'absolute',
        top: '50%',
        left: '50%',
        zIndex: 40,
    },
});