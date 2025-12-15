import { NativeAudioInterfaceModule } from '@/modules/native-audio-interface';
import { useEffect, useRef, useState } from 'react';

export const useAudioPlayer = () => {
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const intervalRef = useRef(0);

  // Start time tracking when playing
  const startTimeTracking = async () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }

    intervalRef.current = setInterval(async () => {
      const time = await NativeAudioInterfaceModule.getCurrentTime();
      setCurrentTime(time);
      
      // Auto-stop when reaching the end
      const dur = await NativeAudioInterfaceModule.getDuration();
      if (time >= dur) {
        stop();
      }
    }, 100); // Update every 100ms for smooth scrubbing
  };

  const play = async (audioUris: string[]) => {
    const count = await NativeAudioInterfaceModule.playAudioInSync(audioUris);
    const dur = await NativeAudioInterfaceModule.getDuration();
    
    console.log('dur: '+ dur);
    setDuration(dur);
    setIsPlaying(true);
    startTimeTracking();
    
    return count;
  };

  const pause = async () => {
    await NativeAudioInterfaceModule.pause();
    setIsPlaying(false);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }
  };

  const resume = async () => {
    await NativeAudioInterfaceModule.resume();
    setIsPlaying(true);
    startTimeTracking();
  };

  const seekTo = async (timeInSeconds: number) => {
    console.log(timeInSeconds);
    await NativeAudioInterfaceModule.seekTo(timeInSeconds);
    setCurrentTime(timeInSeconds);
    setIsPlaying(true);
    startTimeTracking();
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
    pause,
    resume,
    seekTo,
    stop
  };
};