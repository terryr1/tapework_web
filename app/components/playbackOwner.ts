import { useEffect, useRef } from "react";

// Which player screen is in charge of the shared song: the one the user was
// last on. When a song ends, only that screen picks the next one (the feed
// asks the server, an artist page takes the next song in its list), even if
// it's no longer in view, e.g. while settings is open on top of it.
let owner = 0;
let lastId = 0;

export const newPlaybackOwnerId = () => ++lastId;
export const claimPlayback = (id: number) => {
    owner = id;
};
export const ownsPlayback = (id: number) => owner === id;

// Each player screen's Next / Previous, so the lock screen's buttons do
// exactly what the screen in charge would do
type SkipHandlers = { next: () => void; previous: () => void };
const skipHandlers = new Map<number, SkipHandlers>();

/** Lock screen Next / Previous: run the screen in charge's own buttons */
export const skipFromRemote = (direction: 'next' | 'previous') => {
    skipHandlers.get(owner)?.[direction]();
};

/** Registers a screen's Next / Previous (always its latest versions) */
export function useSkipHandlers(id: number, next: () => void, previous: () => void) {
    const latest = useRef({ next, previous });
    latest.current = { next, previous };
    useEffect(() => {
        skipHandlers.set(id, {
            next: () => latest.current.next(),
            previous: () => latest.current.previous(),
        });
        return () => {
            skipHandlers.delete(id);
        };
    }, [id]);
}

/**
 * For a player screen's controls: claims the song while the screen is in
 * view, and calls `onEnded` when a song this screen is in charge of plays
 * to the end on its own.
 */
export function usePlaybackOwner(
    isFocused: boolean,
    endedCount: number,
    onEnded: () => void,
) {
    const id = useRef(0);
    if (!id.current) id.current = newPlaybackOwnerId();

    useEffect(() => {
        if (isFocused) claimPlayback(id.current);
    }, [isFocused]);

    const lastEnded = useRef(endedCount);
    useEffect(() => {
        if (endedCount === lastEnded.current) return;
        lastEnded.current = endedCount;
        if (ownsPlayback(id.current)) onEnded();
    }, [endedCount]);

    return id.current;
}
