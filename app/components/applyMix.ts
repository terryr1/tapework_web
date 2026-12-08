import { ClipDetails } from './mixtape/mixtape';

type MixPlayer = {
    toggleTrack: (index: number, enabled: boolean) => Promise<void>;
    setTrackVolume?: (index: number, volume: number) => void;
};

/**
 * Puts each tile's on/off and volume on the loaded song. The player only
 * loads tiles that have audio, in order (see the player controls' loadSong),
 * so tracks are counted the same way: in the recorder, the new tile has no
 * audio until a take is recorded.
 */
export const applyMix = async (player: MixPlayer, clips: ClipDetails[]) => {
    let track = 0;
    for (const clip of clips) {
        if (!clip.streamUri) continue;
        player.setTrackVolume?.(track, clip.volume ?? 1);
        await player.toggleTrack(track, clip.enabled);
        track++;
    }
};

/** Changes whenever a tile's on/off or volume changes */
export const mixKey = (clips: ClipDetails[]) =>
    clips.map((clip) => `${clip.enabled ? 1 : 0}:${(clip.volume ?? 1).toFixed(2)}`).join(',');
