import { useQueryClient } from '@tanstack/react-query';
import { getAuth } from 'firebase/auth';
import React, { useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator, Alert, Dimensions, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { deleteGroup, Person, saveGroup, Sharing, useGroups } from '../api/tapeworkFunctions';
import SwipeToDelete from './swipeToDelete';
import { MaterialSymbol, MaterialSymbolName } from './materialSymbols';
import { BoldText, Text } from './text';

const RED = '#FF2400';
const MAX_GROUP_NAME = 40;

type Props = {
    visible: boolean;
    // What's picked when it opens (the tape's sharing when editing)
    initial: Sharing;
    // Saving in progress: the Save button spins
    saving?: boolean;
    onCancel: () => void;
    onConfirm: (sharing: Sharing) => void;
    // 'makeGroup': opens straight on "New group", to put a private tape in a
    // group so it can be shared by link. The new group's id comes back
    // through onGroupCreated instead of being picked.
    mode?: 'pick' | 'makeGroup';
    onGroupCreated?: (groupId: string) => void;
};

/**
 * Asked when saving a recording: who can see it. Public, all followers,
 * only you, one of your groups, or a new group (a name and some of your
 * followers: a band, say).
 */
export default function ShareSheet({ visible, initial, saving, onCancel, onConfirm, mode = 'pick', onGroupCreated }: Props) {
    const user = getAuth().currentUser;
    const queryClient = useQueryClient();
    const { data, isLoading } = useGroups(user, visible);
    const groups = data?.groups ?? [];
    const followers = data?.followers ?? [];

    const [picked, setPicked] = useState<Sharing>(initial);
    const startView = mode === 'makeGroup' ? 'newGroup' : 'pick';
    const [view, setView] = useState<'pick' | 'newGroup'>(startView);
    useEffect(() => {
        if (visible) {
            setPicked(initial);
            setView(startView);
        }
    }, [visible]);

    const isPicked = (s: Sharing) =>
        picked.visibility === s.visibility && (s.visibility !== 'group' || picked.groupId === s.groupId);

    // Swiped away: gone from the list at once. Tapes shared with it then
    // play only for you. If it was picked, Public is picked instead.
    const removeGroup = async (groupId: string) => {
        if (!user) return false;
        try {
            await deleteGroup(user, groupId);
        } catch (error) {
            console.warn(error);
            Alert.alert("Couldn't delete the group", 'Please try again.');
            return false;
        }
        queryClient.setQueryData(['groups', user.uid], (old: any) =>
            old ? { ...old, groups: old.groups.filter((g: any) => g.groupId !== groupId) } : old);
        queryClient.invalidateQueries({ queryKey: ['groups', user.uid] });
        if (picked.visibility === 'group' && picked.groupId === groupId) setPicked({ visibility: 'public' });
        return true;
    };

    // A group that was deleted since: nothing is picked until you choose
    const pickedGone = picked.visibility === 'group' && !isLoading && !groups.some((g) => g.groupId === picked.groupId);

    return (
        <Modal animationType="slide" transparent visible={visible} onRequestClose={onCancel}>
            {/* A modal is its own window: swipes (deleting a group) need
                their own gesture root in it */}
            <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <Pressable style={styles.backdrop} onPress={saving ? undefined : onCancel} />
                <View style={styles.sheet}>
                    <View style={styles.handle} />
                    {view === 'pick' ? (
                        <>
                            <BoldText style={styles.title}>Who can hear this?</BoldText>
                            <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
                                <Option icon="public" label="Public" detail="Anyone on Tapework"
                                    selected={isPicked({ visibility: 'public' })}
                                    onPress={() => setPicked({ visibility: 'public' })} />
                                <Option icon="group" label="All followers" detail="Only people who follow you"
                                    selected={isPicked({ visibility: 'followers' })}
                                    onPress={() => setPicked({ visibility: 'followers' })} />
                                <Option icon="lock" label="Private" detail="Only you"
                                    selected={isPicked({ visibility: 'private' })}
                                    onPress={() => setPicked({ visibility: 'private' })} />
                                {isLoading && <ActivityIndicator color="rgba(255,255,255,0.5)" style={{ marginVertical: 12 }} />}
                                {/* Swipe a group left to delete it */}
                                {groups.map((g) => (
                                    <SwipeToDelete key={g.groupId} onDelete={() => removeGroup(g.groupId)}>
                                        <Option icon="diversity_3" label={g.name}
                                            detail={g.members.map((m) => m.name || `@${m.handle}`).join(', ') || 'No one yet'}
                                            selected={isPicked({ visibility: 'group', groupId: g.groupId })}
                                            onPress={() => setPicked({ visibility: 'group', groupId: g.groupId })} />
                                    </SwipeToDelete>
                                ))}
                                <Option icon="add" label="New group" detail="Pick some of your followers"
                                    selected={false} onPress={() => setView('newGroup')} />
                            </ScrollView>
                            <Pressable
                                style={[styles.primary, (saving || pickedGone) && styles.primaryDisabled]}
                                disabled={saving || pickedGone}
                                onPress={() => onConfirm(picked)}
                            >
                                {saving ? <ActivityIndicator color="#fff" /> : <BoldText style={styles.primaryText}>Save</BoldText>}
                            </Pressable>
                            <Pressable style={styles.cancel} onPress={onCancel} disabled={saving}>
                                <Text style={styles.cancelText}>Cancel</Text>
                            </Pressable>
                        </>
                    ) : (
                        <NewGroup
                            followers={followers}
                            hint={mode === 'makeGroup'
                                ? 'Anyone who opens the link you share is added to this group, and hears this tape and the others you share with it.'
                                : undefined}
                            onBack={mode === 'makeGroup' ? onCancel : () => setView('pick')}
                            onCreated={(groupId) => {
                                queryClient.invalidateQueries({ queryKey: ['groups', user?.uid] });
                                if (mode === 'makeGroup') {
                                    onGroupCreated?.(groupId);
                                    return;
                                }
                                setPicked({ visibility: 'group', groupId });
                                setView('pick');
                            }}
                        />
                    )}
                </View>
            </KeyboardAvoidingView>
            </GestureHandlerRootView>
        </Modal>
    );
}

function Option({ icon, label, detail, selected, onPress }: {
    icon: MaterialSymbolName; label: string; detail: string; selected: boolean; onPress: () => void;
}) {
    return (
        <Pressable onPress={onPress} style={({ pressed }) => [styles.row, selected && styles.rowSelected, pressed && styles.rowPressed]}>
            <MaterialSymbol name={icon} size={22} color={selected ? RED : 'rgba(255,255,255,0.8)'} />
            <View style={styles.rowText}>
                <BoldText style={styles.rowLabel} numberOfLines={1}>{label}</BoldText>
                <Text style={styles.rowDetail} numberOfLines={1}>{detail}</Text>
            </View>
            {selected && <MaterialSymbol name="check" size={20} color={RED} />}
        </Pressable>
    );
}

/** A name, and some of your followers ticked */
function NewGroup({ followers, hint, onBack, onCreated }: {
    followers: Person[];
    hint?: string;
    onBack: () => void;
    onCreated: (groupId: string) => void;
}) {
    const user = getAuth().currentUser;
    const [name, setName] = useState('');
    const [search, setSearch] = useState('');
    const [chosen, setChosen] = useState<Set<string>>(new Set());
    const [creating, setCreating] = useState(false);

    const shown = useMemo(() => {
        const term = search.trim().replace(/^@/, '').toLowerCase();
        return term
            ? followers.filter((f) => f.name.toLowerCase().includes(term) || f.handle.toLowerCase().includes(term))
            : followers;
    }, [followers, search]);

    const toggle = (id: string) => setChosen((prev) => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
    });

    // A group can start with no one: people join it with a tape's share link
    const canCreate = name.trim().length > 0 && !creating;
    const create = async () => {
        if (!user || !canCreate) return;
        setCreating(true);
        try {
            const group = await saveGroup(user, { name: name.trim(), memberIds: [...chosen] });
            onCreated(group.groupId);
        } catch (error: any) {
            Alert.alert("Couldn't make the group", error?.message ?? 'Please try again.');
        } finally {
            setCreating(false);
        }
    };

    return (
        <>
            <View style={styles.titleRow}>
                <Pressable onPress={onBack} hitSlop={10} accessibilityLabel="Back">
                    <MaterialSymbol name="arrow_back_ios_new" size={18} color="#fff" />
                </Pressable>
                <BoldText style={[styles.title, { marginBottom: 0 }]}>New group</BoldText>
            </View>
            <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Name your group"
                placeholderTextColor="rgba(255,255,255,0.3)"
                maxLength={MAX_GROUP_NAME}
                selectionColor={RED}
                autoFocus
            />
            {!!hint && <Text style={styles.empty}>{hint}</Text>}
            {followers.length === 0 ? (
                <Text style={styles.empty}>
                    {"No one follows you yet, so there's no one to pick. You can still make the group, then share a tape's link to bring people in."}
                </Text>
            ) : (
                <>
                    {followers.length > 8 && (
                        <TextInput
                            style={[styles.input, styles.search]}
                            value={search}
                            onChangeText={setSearch}
                            placeholder="Search your followers"
                            placeholderTextColor="rgba(255,255,255,0.3)"
                            autoCapitalize="none"
                            autoCorrect={false}
                            selectionColor={RED}
                        />
                    )}
                    <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
                        {shown.map((f) => {
                            const on = chosen.has(f.userId);
                            return (
                                <Pressable key={f.userId} onPress={() => toggle(f.userId)}
                                    style={({ pressed }) => [styles.row, on && styles.rowSelected, pressed && styles.rowPressed]}>
                                    <View style={styles.rowText}>
                                        <BoldText style={styles.rowLabel} numberOfLines={1}>{f.name || `@${f.handle}`}</BoldText>
                                        {!!f.handle && <Text style={styles.rowDetail} numberOfLines={1}>@{f.handle}</Text>}
                                    </View>
                                    <View style={[styles.tick, on && styles.tickOn]}>
                                        {on && <MaterialSymbol name="check" size={16} color="#fff" />}
                                    </View>
                                </Pressable>
                            );
                        })}
                    </ScrollView>
                </>
            )}
            <Pressable style={[styles.primary, !canCreate && styles.primaryDisabled]} disabled={!canCreate} onPress={create}>
                {creating
                    ? <ActivityIndicator color="#fff" />
                    : <BoldText style={styles.primaryText}>{chosen.size > 0 ? `Create group (${chosen.size})` : 'Create group'}</BoldText>}
            </Pressable>
        </>
    );
}

const styles = StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.5)',
    },
    sheet: {
        backgroundColor: '#1e1e1e',
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        padding: 16,
        paddingBottom: 36,
        maxHeight: Dimensions.get('window').height * 0.85,
    },
    handle: {
        width: 36,
        height: 4,
        borderRadius: 2,
        backgroundColor: 'rgba(255,255,255,0.2)',
        alignSelf: 'center',
        marginBottom: 16,
    },
    title: {
        fontSize: 15,
        color: '#fff',
        marginBottom: 10,
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginBottom: 12,
    },
    list: {
        flexGrow: 0,
        maxHeight: Dimensions.get('window').height * 0.45,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 10,
        marginBottom: 4,
    },
    // Same see-through white as the selected row on the artist page
    rowSelected: {
        backgroundColor: 'rgba(255,255,255,0.08)',
    },
    rowPressed: {
        backgroundColor: 'rgba(255,255,255,0.12)',
    },
    rowText: {
        flex: 1,
    },
    rowLabel: {
        fontSize: 15,
        color: '#fff',
    },
    rowDetail: {
        fontSize: 12,
        color: 'rgba(255,255,255,0.5)',
        marginTop: 2,
    },
    tick: {
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: 1.5,
        borderColor: 'rgba(255,255,255,0.35)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    tickOn: {
        backgroundColor: RED,
        borderColor: RED,
    },
    input: {
        backgroundColor: 'rgba(255,255,255,0.07)',
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 15,
        color: '#fff',
        fontFamily: 'Quicksand_600SemiBold',
        marginBottom: 10,
    },
    search: {
        fontSize: 14,
        fontFamily: undefined,
    },
    empty: {
        fontSize: 13,
        color: 'rgba(255,255,255,0.55)',
        marginVertical: 12,
    },
    primary: {
        backgroundColor: RED,
        borderRadius: 10,
        paddingVertical: 13,
        alignItems: 'center',
        marginTop: 12,
    },
    primaryDisabled: {
        opacity: 0.4,
    },
    primaryText: {
        fontSize: 15,
        color: '#fff',
    },
    cancel: {
        paddingVertical: 14,
        alignItems: 'center',
        marginTop: 4,
    },
    cancelText: {
        fontSize: 14,
        color: 'rgba(255,255,255,0.45)',
        fontWeight: '600',
    },
});
