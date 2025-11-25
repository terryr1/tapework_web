import { textColor } from '@/app/constants';
import { StyleProp, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import { BoldText, Text } from '../text';
import MixtapeArt from './mixtapeArt';
import SpinningReels from './reel';


type ClipDetails = {
    artistName: string,
    title: string,
    //should add image here as well
}

type Props = {
    artUri: string;
    style?: StyleProp<ViewStyle>;
    widthPercentage: number;
    clipDetails: ClipDetails;
    onClick: Function;
    isPlaying: boolean;
};


export default function Mixtape(props: Props) {

    return (
        <TouchableOpacity onPress={() => props.onClick()} style={[styles.songContainer, props.style]}>
            <MixtapeArt
                widthPercentage={props.widthPercentage}
                grayscale={false}
                artUri={props.artUri}
                style={{ zIndex: 10, }}
            />
            <SpinningReels
                style={{ zIndex: 201, position: 'absolute', }}
                isPlaying={props.isPlaying}
                reelSize={60}
                leftStyle={{ marginTop: '24%', marginLeft: '23%' }}
                rightStyle={{ marginTop: '24%', marginLeft: '58%' }}
            />
            <BoldText style={styles.songName} numberOfLines={1}>{props.clipDetails.title}</BoldText>
            <Text style={styles.artistName} numberOfLines={1}>{props.clipDetails.artistName}</Text>
         </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    songContainer: {
        alignItems: 'flex-start',
        zIndex: 20,
    },
    songName: {
        color: textColor,
        fontSize: 20,
        fontWeight: '500',
        marginLeft: '5%'
        // textAlign: 'left',
        // maxWidth: '90%', // keep it from overflowing horizontally
        // // backgroundColor: 'yellow',
        // borderRadius: 5,
    },
    artistName: {
        color: 'rgba(255,255,255,.8)',
        fontSize: 16,
        fontWeight: '400',
        marginLeft: '5%'

        // textAlign: 'left',
        // marginTop: 5,
        // zIndex: 5,
        // backgroundColor: 'red',
    },
});
