import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

// Audible reel scrubbing is only implemented in the iOS native module. It
// also needs a native build that includes it: an older installed build has
// the new JS but not the new Swift functions. Everywhere it's missing, the
// reel still moves the playhead and seeks on release.
const supportsAudioScrub =
  Platform.OS === 'ios' &&
  typeof NativeAudioInterfaceModule.beginScrub === 'function' &&
  typeof NativeAudioInterfaceModule.scrubTo === 'function' &&
  typeof NativeAudioInterfaceModule.endScrub === 'function';

let warnedNoAudioScrub = false;

export const useAudioPlayer = () => {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const intervalRef = useRef(0);
  const scrubbingRef = useRef(false);

  // Start time tracking when playing
  const startTimeTracking = async () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }

    intervalRef.current = setInterval(async () => {
      // While scrubbing, the reel drives currentTime directly
      if (scrubbingRef.current) return;

      const time = await NativeAudioInterfaceModule.getCurrentTime();
      setCurrentTime(time);

      // Auto-stop when reaching the end
      const dur = await NativeAudioInterfaceModule.getDuration();
      if (time >= dur) {
        stop();
      }
    }, 100); // Update every 100ms for smooth scrubbing
  };

  const setLoop = async (loop: boolean) => {
    await NativeAudioInterfaceModule.setLoop(loop);
  }

  const play = async () => {
    console.log('playing in the hook');
    await NativeAudioInterfaceModule.play();

    setIsPlaying(true);
    startTimeTracking();
  }

  const loadAudio = async (audioUris: string[], enabled: boolean[]) => {
    const count = await NativeAudioInterfaceModule.loadAudioInSync(audioUris, enabled);
    const dur = await NativeAudioInterfaceModule.getDuration();
    const time = await NativeAudioInterfaceModule.getCurrentTime();

    // Loading replaces the song and leaves the native player paused at 0.
    // Match that here, or the button keeps showing pause over a silent song.
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }
    setIsPlaying(false);
    setCurrentTime(time);
    setDuration(dur);

    return count;
  };

  const pause = async () => {
    await NativeAudioInterfaceModule.pause();
    setIsPlaying(false);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }
  };

  const toggleTrack = async (index: number, mute: boolean) => {
    if (!(mute == null)) {
      await NativeAudioInterfaceModule.toggleTrack(index, mute);
    }
  };

  const resume = async () => {
    console.log('resuming in the hook');
    await NativeAudioInterfaceModule.resume();
    setIsPlaying(true);
    startTimeTracking();
  };

  const seekTo = async (timeInSeconds: number) => {
    console.log('seek to ', timeInSeconds);
    await NativeAudioInterfaceModule.seekTo(timeInSeconds);
    setCurrentTime(timeInSeconds);
    // setIsPlaying(true);
    // startTimeTracking();
  };

  // Reel scrubbing: audio follows the reel while held, like a record.
  const beginScrub = () => {
    scrubbingRef.current = true;
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }
    if (supportsAudioScrub) {
      NativeAudioInterfaceModule.beginScrub();
    } else if (!warnedNoAudioScrub) {
      warnedNoAudioScrub = true;
      console.warn(
        'Reel scrubbing is silent: the installed app build does not include the native scrub code. Install a newer development build.'
      );
    }
  };

  const scrubTo = (timeInSeconds: number, rate: number) => {
    if (!scrubbingRef.current) return;
    setCurrentTime(timeInSeconds);
    if (supportsAudioScrub) {
      NativeAudioInterfaceModule.scrubTo(timeInSeconds, rate);
    }
  };

  const endScrub = async (timeInSeconds: number) => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;

    if (supportsAudioScrub) {
      NativeAudioInterfaceModule.endScrub(timeInSeconds);
    } else {
      await NativeAudioInterfaceModule.seekTo(timeInSeconds);
    }

    setCurrentTime(timeInSeconds);
    const playing = await NativeAudioInterfaceModule.isPlaying();
    setIsPlaying(playing);
    if (playing) {
      startTimeTracking();
    }
  };

  const stop = async () => {
    await NativeAudioInterfaceModule.stop();
    setIsPlaying(false);
    setCurrentTime(0);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }
  };

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
      stop();
    };
  }, []);

  return {
    currentTime,
    duration,
    isPlaying,
    play,
    loadAudio,
    pause,
    resume,
    seekTo,
    stop,
    toggleTrack,
    setLoop,
    beginScrub,
    scrubTo,
    endScrub
  };
};