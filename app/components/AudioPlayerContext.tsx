import { useAudioPlayer } from '@/hooks/use-audio-player';
import React, { createContext, useContext } from 'react';

const AudioPlayerContext = createContext<ReturnType<typeof useAudioPlayer> | null>(null);

export const AudioPlayerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const audioPlayer = useAudioPlayer();

  return (
    <AudioPlayerContext.Provider value={audioPlayer}>
      {children}
    </AudioPlayerContext.Provider>
  );
};

export const useGlobalAudioPlayer = () => {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) {
    throw new Error('useGlobalAudioPlayer must be used inside AudioPlayerProvider');
  }
  return ctx;
};