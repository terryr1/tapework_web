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
    id: string
}

type Props = {
    style?: StyleProp<ViewStyle>;
    widthPercentage: number;
    clipDetailsList: ClipDetails[];
    onClick: Function;
    isPlaying: boolean;
    updateClip: Function;
    scrubbable?: boolean;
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