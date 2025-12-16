import React from 'react';
import { ImageBackground, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Mixtape, { ClipDetails } from '../components/mixtape/mixtape';

type Props = {
    style?: StyleProp<ViewStyle>;
    clipDetailsList: ClipDetails[];
    isPlaying: boolean;
    onClick: Function;
    onCurrentlyPlayingChanged: Function;
};

// ref https://github.com/catalinmiron/react-native-advanced-stack-flatlist-carousel/blob/master/App.js
export default function TapeFeed(props: Props) {

    return (
        props.clipDetailsList.length > 0 ?
            (<View style={[styles.container, props.style]}>
                <ImageBackground source={{ uri: props.clipDetailsList[0].artUri }} // ➡️ Use 'source' prop for the image URI
                    style={{
                        position: 'absolute',
                        width: '100%',
                        height: 1000,
                        marginTop: -250,
                    }}>
                    <View
                        style={{
                            flex: 1, // Ensures the overlay fills the ImageBackground area
                            backgroundColor: 'rgba(0,0,0,.8)', // Set the transparent color here
                            justifyContent: 'center',
                            alignItems: 'center',
                        }}
                    ></View>
                </ImageBackground>

                <Mixtape
                    widthPercentage={.85}
                    clipDetailsList={props.clipDetailsList}
                    style={{ marginHorizontal: 30 }}
                    onClick={() => props.onClick()}
                    isPlaying={props.isPlaying} />
            </View>) : <></>
    );

}

const styles = StyleSheet.create({
    container: {
        width: '100%',
    }
});
