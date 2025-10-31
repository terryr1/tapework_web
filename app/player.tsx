import { View, StyleSheet, Button } from 'react-native';
import { useAudioPlayer } from 'expo-audio';


export interface PlayerProps {
    uri: string;
}

const Player: React.FC<PlayerProps> = ({uri}) => {

  console.log('uri');
  console.log(uri);

  const player = useAudioPlayer(uri);

  return (
    <View style={styles.container}>
      <Button title="Play Sound" onPress={() => player.play()} />
      <Button
        title="Replay Sound"
        onPress={() => {
          player.seekTo(0);
          player.play();
        }}
      />
    </View>
  );
}

export default Player;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: '#ecf0f1',
    padding: 10,
  },
});