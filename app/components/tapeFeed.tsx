import { Dimensions, FlatList, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Mixtape, { ClipDetails } from '../components/mixtape/mixtape';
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

    return (
        <View style={[styles.container, props.style]}>
            <FlatList
                style={{ zIndex: 100, marginTop: 150, marginLeft: 5, maxHeight: screenHeight * .22 }}
                data={props.clipDetailsList.slice(1, props.clipDetailsList.length)}
                horizontal={false}
                renderItem={({ item, index }) => {
                    return (
                        <MixtapeListItem
                            widthPercentage={.175}
                            clipDetails={item}
                            style={{ marginTop: 20, marginLeft: 10, }}
                            onClick={() => props.onClick(item)}
                            isPlaying={props.isPlaying} />
                    );
                }}
            />
            <Mixtape
                widthPercentage={.85}
                clipDetails={props.clipDetailsList[0]}
                style={{ marginBottom: 200, marginLeft: 10 }}
                onClick={() => props.onClick()}
                isPlaying={props.isPlaying} />
        </View>
    );

}

const styles = StyleSheet.create({
    container: {
        width: '90%', flex: 1, // This ensures the View takes up the entire screen
        justifyContent: 'space-between', // Centers content vertically
        alignItems: 'flex-start', // Centers content horizontally }
        // backgroundColor: 'blue',
        position: 'absolute', height: '100%'
    }
});
