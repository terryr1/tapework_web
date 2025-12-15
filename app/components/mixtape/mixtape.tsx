import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import MixtapeArt from './mixtapeArt';
import { Reel } from './reel';


export type ClipDetails = {
    artistName: string,
    title: string,
    artUri: string,
    artistId: string,
    streamUrl: string
}

type Props = {
    style?: StyleProp<ViewStyle>;
    widthPercentage: number;
    clipDetailsList: ClipDetails[];
    onClick: Function;
    isPlaying: boolean;
};


export default function Mixtape(props: Props) {


    const reelSize = 100 * props.widthPercentage;

    return (
        <TouchableOpacity onPress={() => props.onClick()} style={[styles.songContainer, props.style]}>

            <View style={styles.artWrapper}>
                <MixtapeArt
                    widthPercentage={props.widthPercentage}
                    grayscale={false}
                    artUris={props.clipDetailsList.map(clip => clip.artUri)}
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
                    />
                </View>
            </View>

        </TouchableOpacity>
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