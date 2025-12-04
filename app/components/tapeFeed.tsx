import { Dimensions, FlatList, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Mixtape, { ClipDetails } from '../components/mixtape/mixtape';
import { useAccentColor } from './ColorContext';
import MixtapeListItem from './mixtape/mixtapeListItem';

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

    return (
        <View style={[styles.container, props.style]}>
            <FlatList
                style={{ zIndex: 100, marginLeft: 25, maxHeight: screenHeight * .15, marginTop: 0, marginBottom: 30 }}
                data={props.clipDetailsList.slice(1, props.clipDetailsList.length)}
                horizontal={false}
                showsVerticalScrollIndicator={false}
                renderItem={({ item, index }) => {
                    return (
                        <MixtapeListItem
                            widthPercentage={.16}
                            clipDetails={item}
                            style={{ marginTop: 20, marginLeft: 15, }}
                            onClick={() => props.onClick(item)}
                            isPlaying={props.isPlaying} />
                    );
                }}
            />
            <Mixtape
                widthPercentage={.85}
                clipDetails={props.clipDetailsList[0]}
                style={{ marginBottom: 360, marginLeft: 30 }}
                onClick={() => props.onClick()}
                isPlaying={props.isPlaying} />
        </View>
    );

}

const styles = StyleSheet.create({
    container: {
        width: '100%',  // This ensures the View takes up the entire screen
        justifyContent: 'space-between', // Centers content vertically
        alignItems: 'flex-start', // Centers content horizontally }
        // backgroundColor: 'blue',
        position: 'absolute', 
        marginTop: 140
    }
});
