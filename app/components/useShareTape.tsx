import { useQueryClient } from '@tanstack/react-query';
import { User } from 'firebase/auth';
import React, { useState } from 'react';
import { Alert, Share } from 'react-native';
import { getShareLink, setTapeSharing } from '../api/tapeworkFunctions';
import ShareSheet from './shareSheet';

/**
 * Sharing a tape by link, for any screen. `shareTape(id, title)` gives the
 * tape's link to the phone's share sheet. A group's tape carries the group's
 * invite, so whoever opens the link joins the group. Your own private tape
 * first asks for a group to go in (the `shareSheet` element, which the screen
 * must render once).
 */
export function useShareTape(user: User | null) {
    const queryClient = useQueryClient();
    // A private tape waiting for a group
    const [needsGroup, setNeedsGroup] = useState<{ id: string; title: string } | null>(null);

    const shareTape = async (compositeId: string | null | undefined, title: string) => {
        if (!user || !compositeId) return;
        try {
            const result = await getShareLink(user, compositeId);
            if ('needsGroup' in result) {
                Alert.alert(
                    'This tape is private',
                    'Make a group to share it with. Anyone who opens the link joins the group, and hears this tape and the others you share with it.',
                    [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Make a group', onPress: () => setNeedsGroup({ id: compositeId, title }) },
                    ],
                );
                return;
            }
            await Share.share({ message: `Listen to "${title || 'a tape'}" on Tapework: ${result.link}` });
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

    return { shareTape, shareSheet };
}
