import React, { useEffect } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Mixtape, { ClipDetails } from '../components/mixtape/mixtape';

type Props = {
    style?: StyleProp<ViewStyle>;
    clipDetailsList: ClipDetails[];
    isPlaying: boolean;
    onClick: Function;
    onCurrentlyPlayingChanged: Function;
    updateClip: Function;
    widthPercentage?: number
    scrubbable?: boolean;
    // Recorder only: hold a tile and move up/down to set its volume
    adjustVolume?: boolean;
    // Feed: press and hold a tile to open that layer's artist
    onTileLongPress?: (index: number) => void;
};

// ref https://github.com/catalinmiron/react-native-advanced-stack-flatlist-carousel/blob/master/App.js
export default function TapeFeed(props: Props) {

    useEffect(() => {
        console.log(props.isPlaying);
    }, [props.isPlaying])

    return (
        props.clipDetailsList.length > 0 ?
            (<View style={[styles.container, props.style]}>
                <Mixtape
                    widthPercentage={props.widthPercentage ? props.widthPercentage : .85}
                    clipDetailsList={props.clipDetailsList}
                    style={{ marginHorizontal: 30 }}
                    onClick={() => props.onClick(props.clipDetailsList[0].artistId)}
                    updateClip={props.updateClip}
                    isPlaying={props.isPlaying}
                    scrubbable={props.scrubbable}
                    adjustVolume={props.adjustVolume}
                    onTileLongPress={props.onTileLongPress} />
            </View>) : <></>
    );

}

const styles = StyleSheet.create({
    container: {
        width: '100%',
    }
});
