import { ReactNode } from 'react';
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

    console.log(`Rendering TapeFeed with ${props.clipDetailsList[0].artUri} items.`);

    const section1: ReactNode[] = [];
    props.clipDetailsList.forEach((clipDetails, index) => {
        if (index % 2 === 1 || index === 0) return;
        section1.push(
            <MixtapeArt
                widthPercentage={.15}
                grayscale={false}
                artUri={clipDetails.artUri}
                style={{ zIndex: 10 }} />
        );
    });

    const section2: ReactNode[] = []
    props.clipDetailsList.forEach((clipDetails, index) => {
        if (index % 2 === 0) return;
        section2.push(
            <MixtapeArt
                widthPercentage={.15}
                grayscale={false}
                artUri={clipDetails.artUri}
                style={{ zIndex: 10 }} />
        );
    });

    return (
        <View style={[styles.container, props.style]}>
            <View style={{ flexDirection: 'column' }}>
                <View style={{ flexDirection: 'row', height: 175, marginHorizontal: 20 }}>
                    <View style={{ flexDirection: 'column', width: '50%' }}>
                        <Mixtape
                            widthPercentage={.4}
                            clipDetails={props.clipDetailsList[0]}
                            style={{ flex: 1 }}
                            onClick={() => props.onClick()}
                            isPlaying={props.isPlaying} />
                    </View>
                    <View style={{ flexDirection: 'column', width: '50%', gap: 20, height: '100%', flexWrap: 'wrap' }}>
                        {section1}
                    </View>
                </View>
                <View style={{ flexDirection: 'row', height: 175, marginHorizontal: 20, gap: 20, width: '50%', flexWrap: 'wrap' }}>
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
