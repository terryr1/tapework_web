import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { useEffect, useRef } from 'react';
import { useGlobalAudioPlayer } from './AudioPlayerContext';
import { useNowPlaying } from './NowPlayingContext';
import { skipFromRemote } from './playbackOwner';

/**
 * The song on the lock screen, in Control Center and the notification
 * dropdown, like Spotify: title, artist, album art and a progress bar, with
 * play/pause, previous, next and seeking. Headphone and AirPods buttons go
 * through the same commands.
 *
 * Next / Previous run the buttons of the player screen you were last on
 * (the feed asks for a new song, an artist page moves through its list).
 * Builds made before this was added just don't show the controls.
 *
 * Renders nothing; mount once inside the audio and now-playing providers.
 */

// A position this far from where the lock screen expects it means a seek or
// scrub happened, so tell it the new position
const DRIFT_SECONDS = 1.5;

export default function LockScreenControls() {
    const player = useGlobalAudioPlayer();
    const nowPlaying = useNowPlaying();
    // The latest player, for commands that arrive between renders
    const playerRef = useRef(player);
    playerRef.current = player;

    // Buttons pressed outside the app
    useEffect(() => {
        const sub = NativeAudioInterfaceModule.addListener?.('onRemoteCommand', ({ command, position }) => {
            const p = playerRef.current;
            const start = () => (p.currentTime > 0 ? p.resume() : p.play());
            switch (command) {
                case 'play':
                    start();
                    break;
                case 'pause':
                    p.pause();
                    break;
                case 'toggle':
                    p.isPlaying ? p.pause() : start();
                    break;
                case 'next':
                    skipFromRemote('next');
                    break;
                case 'previous':
                    skipFromRemote('previous');
                    break;
                case 'seek':
                    if (typeof position === 'number') p.seekTo(position);
                    break;
            }
        });
        return () => sub?.remove();
    }, []);

    // What the lock screen shows: set when the song changes
    const title = nowPlaying.compositeData?.title || nowPlaying.clips[0]?.title || '';
    const artist = nowPlaying.compositeData?.artistName || nowPlaying.clips[0]?.artistName || '';
    const art = nowPlaying.clips[0]?.artUri || '';
    const last = useRef({ time: 0, at: 0, playing: false });

    useEffect(() => {
        const set = NativeAudioInterfaceModule.setNowPlaying;
        if (!set) return;
        if (!nowPlaying.compositeId) {
            NativeAudioInterfaceModule.clearNowPlaying?.();
            return;
        }
        set(title || 'Tapework', artist, art, player.duration || 0, player.currentTime || 0, player.isPlaying);
        last.current = { time: player.currentTime || 0, at: Date.now(), playing: player.isPlaying };
    }, [nowPlaying.compositeId, title, artist, art, player.duration]);

    // Playing / paused, and the position after a seek or scrub. (While it
    // plays, iOS moves the progress bar along by itself.)
    useEffect(() => {
        const update = NativeAudioInterfaceModule.updateNowPlaying;
        if (!update || !nowPlaying.compositeId) return;
        const now = Date.now();
        const l = last.current;
        const expected = l.time + (l.playing ? (now - l.at) / 1000 : 0);
        const changedState = l.playing !== player.isPlaying;
        const drifted = Math.abs((player.currentTime || 0) - expected) > DRIFT_SECONDS;
        if (!changedState && !drifted) return;
        update(player.currentTime || 0, player.isPlaying);
        last.current = { time: player.currentTime || 0, at: now, playing: player.isPlaying };
    }, [player.isPlaying, player.currentTime, nowPlaying.compositeId]);

    return null;
}
