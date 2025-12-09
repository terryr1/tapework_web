import React, { ReactNode } from 'react';
import { Dimensions, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Mixtape, { ClipDetails } from '../components/mixtape/mixtape';
import { useAccentColor } from './ColorContext';
import MixtapeArt from './mixtape/mixtapeArt';

type Props = {
    style?: StyleProp<ViewStyle>;
    clipDetailsList: ClipDetails[];
    isPlaying: boolean;
    onClick: Function;
    onCurrentlyPlayingChanged: Function;
};

// ref https://github.com/catalinmiron/react-native-advanced-stack-flatlist-carousel/blob/master/App.js
export default function TapeFeed(props: Props) {

    // props.onCurrentlyPlayingChanged(props.clipDetailsList[0]);
    const screenHeight = Dimensions.get('window').height;
    const { accentColor } = useAccentColor();

    const section1: ReactNode[] = [];
    props.clipDetailsList.forEach((clipDetails, index) => {
        console.log('adding');
        if (index % 2 === 1 || index === 0) return;
        section1.push(
            <MixtapeArt
                widthPercentage={.15}
                grayscale={false}
                artUri={clipDetails.artUri}
                style={{ zIndex: 10, paddingVertical: 5, paddingLeft: 20 }} />
        );
    });

    console.log('section1: ' + section1);

    const section2: ReactNode[] = []
    props.clipDetailsList.forEach((clipDetails, index) => {
        if (index % 2 === 0) return;
        section2.push(
            <MixtapeArt
                widthPercentage={.15}
                grayscale={false}
                artUri={clipDetails.artUri}
                style={{ zIndex: 10, paddingHorizontal: 5, paddingTop: 20}} />
        );
    });

    const grid1 = (clips: ReactNode[]) => {
        return (<View>
            <Mixtape
                widthPercentage={.85}
                clipDetails={props.clipDetailsList[0]}
                style={{ flex: 1 }}
                onClick={() => props.onClick()}
                isPlaying={props.isPlaying} />
        </View>)
    };

    return (
        <View style={[styles.container, props.style]}>
            <View style={{ flexDirection: 'column' }}>
                <View style={{ flexDirection: 'row', marginHorizontal: 20 }}>
                    <View style={{ flexDirection: 'column'}}>
                        <Mixtape
                            widthPercentage={props.clipDetailsList.length == 1 ? .9 : .65}
                            clipDetails={props.clipDetailsList[0]}
                            style={{}}
                            onClick={() => props.onClick()}
                            isPlaying={props.isPlaying} />
                    </View>
                    <View style={{ flexDirection: 'column', gap: 20, flexWrap: 'wrap'}}>
                        {section1}
                    </View>
                </View>
                <View style={{ flexDirection: 'row', marginHorizontal: 20, gap: 20, flexWrap: 'wrap'}}>
                    {section2}
                </View>
            </View>

        </View>
    );

}

const styles = StyleSheet.create({
    container: {
        width: '100%',  // This ensures the View takes up the entire screen
        // backgroundColor: 'blue',

    }
});
