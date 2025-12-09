import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import MixtapeArt from './mixtapeArt';
import { Reel } from './reel';


export type ClipDetails = {
    artistName: string,
    title: string,
    artUri: string,
    artistId: string
    //should add image here as well
}

type Props = {
    style?: StyleProp<ViewStyle>;
    widthPercentage: number;
    clipDetails: ClipDetails;
    onClick: Function;
    isPlaying: boolean;
};


export default function Mixtape(props: Props) {

    console.log(`Rendering mixtape for clip: ${props.clipDetails.artUri}`);

    return (
        <TouchableOpacity onPress={() => props.onClick()} style={[styles.songContainer, props.style]}>
            <MixtapeArt
                widthPercentage={props.widthPercentage}
                grayscale={false}
                artUri={props.clipDetails.artUri}
                style={{ zIndex: 10, }}
            />
            <View style={[styles.reelAbsolute,]}>
                <Reel size={100 * props.widthPercentage} isPlaying={props.isPlaying} speed="left" />
            </View>

        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    songContainer: {
        alignItems: 'flex-start',
        zIndex: 20,
    },
    reelAbsolute: {
        position: 'absolute',
        zIndex: 40,
        marginTop: 125,
        marginLeft: 125
    },
});
