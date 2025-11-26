import { textColor } from '@/app/constants';
import { StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle } from 'react-native';
import { BoldText, Text } from '../text';
import MixtapeArt from './mixtapeArt';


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

    return (
        <TouchableOpacity onPress={() => props.onClick()} style={[styles.container, props.style]}>
            <MixtapeArt
                widthPercentage={props.widthPercentage}
                grayscale={false}
                artUri={props.clipDetails.artUri}
                style={styles.art}
            />
            <View>
                <BoldText style={styles.title} numberOfLines={1}>{props.clipDetails.title}</BoldText>
                <Text style={styles.artist} numberOfLines={1}>{props.clipDetails.artistName}</Text>
            </View>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    container: {
        flexDirection: 'row',      // ← side-by-side
        alignItems: 'center',
        // backgroundColor: 'blue'
    },

    art: {
        marginRight: 12,           // space between art + text
        // backgroundColor: 'yellow'
    },

    textArea: {
        flex: 1,                   // take remaining space on the right
        flexDirection: 'column',   // title above artist
        justifyContent: 'center',
        backgroundColor: 'red',
    },

    title: {
        color: textColor,
        fontSize: 16,
        fontWeight: '500',
    },

    artist: {
        color: 'rgba(255,255,255,.8)',
        fontSize: 12,
        marginTop: 2,
    },
});
