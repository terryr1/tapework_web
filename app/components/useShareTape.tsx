import { WEB_ORIGIN } from '@/services/env';
import { useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { User } from 'firebase/auth';
import React, { useState } from 'react';
import { Alert, Share } from 'react-native';
import { getShareLink, setTapeSharing, sharingOf } from '../api/tapeworkFunctions';
import ShareSheet from './shareSheet';

// A group tape's link (it carries the group's secret code, so only the server
// has it) is fetched ahead of time and kept for a few minutes
const LINK_KEPT_MS = 5 * 60 * 1000;
const groupLinks = new Map<string, { link: string; at: number }>();
const groupLinkFor = (compositeId: string) => {
    const kept = groupLinks.get(compositeId);
    return kept && Date.now() - kept.at < LINK_KEPT_MS ? kept.link : null;
};

/**
 * Sharing a tape by link, for any screen. `shareTape(id, title, data)` gives
 * the tape's link to the phone's share sheet. A group's tape carries the
 * group's invite, so whoever opens the link joins the group. Your own private
 * tape first asks for a group to go in (the `shareSheet` element, which the
 * screen must render once).
 *
 * Passing the tape's data (`compositeData`) makes it fast: a public or
 * followers-only tape's link is just the site address and the tape's id, so
 * it's built on the phone with no waiting, and a private tape is known to be
 * private. Only a group tape needs the server, and `prefetchLink` fetches
 * that link early (call it when the tape comes on screen) so tapping Share
 * has it ready.
 */
export function useShareTape(user: User | null) {
    const queryClient = useQueryClient();
    // A private tape waiting for a group
    const [needsGroup, setNeedsGroup] = useState<{ id: string; title: string } | null>(null);

    const askForGroup = (id: string, title: string) =>
        Alert.alert(
            'This tape is private',
            'Make a group to share it with. Anyone who opens the link joins the group, and hears this tape and the others you share with it.',
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Make a group', onPress: () => setNeedsGroup({ id, title }) },
            ],
        );

    const openShare = (link: string, title: string) =>
        Share.share({ message: `Listen to "${title || 'a tape'}" on Tapework: ${link}` });

    const prefetchLink = (compositeId: string | null | undefined, data?: any) => {
        if (!user || !compositeId || sharingOf(data).visibility !== 'group' || groupLinkFor(compositeId)) return;
        getShareLink(user, compositeId)
            .then((result) => {
                if ('link' in result) groupLinks.set(compositeId, { link: result.link, at: Date.now() });
            })
            .catch(() => { });
    };

    const shareTape = async (compositeId: string | null | undefined, title: string, data?: any) => {
        if (!user || !compositeId) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => { });
        try {
            const visibility = data ? sharingOf(data).visibility : null;
            // Known without asking the server
            if (visibility === 'public' || visibility === 'followers') {
                await openShare(`${WEB_ORIGIN}/t/${compositeId}`, title);
                return;
            }
            if (visibility === 'private' && data?.artistId === user.uid) {
                askForGroup(compositeId, title);
                return;
            }
            if (visibility === 'group') {
                const ready = groupLinkFor(compositeId);
                if (ready) {
                    await openShare(ready, title);
                    return;
                }
            }
            const result = await getShareLink(user, compositeId);
            if ('needsGroup' in result) {
                askForGroup(compositeId, title);
                return;
            }
            if (result.visibility === 'group') groupLinks.set(compositeId, { link: result.link, at: Date.now() });
            await openShare(result.link, title);
        } catch (error) {
            console.warn(error);
            Alert.alert("Couldn't share the tape", 'Please try again.');
        }
    };

    // The new group is where the private tape goes; then the link can be shared
    const putTapeInGroup = async (groupId: string) => {
        const tape = needsGroup;
        setNeedsGroup(null);
        if (!tape || !user) return;
        try {
            await setTapeSharing(user, tape.id, { visibility: 'group', groupId });
            queryClient.invalidateQueries({ queryKey: ['artistClips'] });
            queryClient.invalidateQueries({ queryKey: ['clip'] });
            // The tape's data on screen still says private: ask the server
            await shareTape(tape.id, tape.title);
        } catch (error) {
            console.warn(error);
            Alert.alert("Couldn't put the tape in the group", 'Please try again.');
        }
    };

    const shareSheet = (
        <ShareSheet
            visible={!!needsGroup}
            mode="makeGroup"
            initial={{ visibility: 'private' }}
            onCancel={() => setNeedsGroup(null)}
            onConfirm={() => { }}
            onGroupCreated={putTapeInGroup}
        />
    );

    return { shareTape, prefetchLink, shareSheet };
}
