import Constants from 'expo-constants';
import { api } from '@/services/env';
import { getAuth } from 'firebase/auth';
import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View,
} from 'react-native';
import { BoldText, Text } from './text';

type Props = {
    visible: boolean;
    onClose: () => void;
};

const MAX_LENGTH = 2000;

/** A sheet for sending the team a message: ideas, bugs, anything */
export default function FeedbackModal({ visible, onClose }: Props) {
    const [message, setMessage] = useState('');
    const [sending, setSending] = useState(false);

    useEffect(() => {
        if (visible) {
            setMessage('');
            setSending(false);
        }
    }, [visible]);

    const send = async () => {
        const user = getAuth().currentUser;
        const text = message.trim();
        if (!user || !text || sending) return;
        setSending(true);
        try {
            const idToken = await user.getIdToken();
            const res = await fetch(api('/send-feedback'), {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${idToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    message: text,
                    appVersion: Constants.expoConfig?.version ?? null,
                    platform: `${Platform.OS} ${Platform.Version}`,
                }),
            });
            if (!res.ok) throw new Error(`feedback failed (${res.status})`);
            onClose();
            Alert.alert('Thanks!', 'Your feedback was sent.');
        } catch (e) {
            console.warn(e);
            Alert.alert("Couldn't send feedback", 'Please try again.');
        } finally {
            setSending(false);
        }
    };

    return (
        <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <Pressable style={styles.backdrop} onPress={onClose} />
                <View style={styles.sheet}>
                    <View style={styles.handle} />
                    <BoldText style={styles.title}>Send feedback</BoldText>
                    <Text style={styles.help}>Ideas, bugs, anything. It goes straight to the Tapework team.</Text>
                    <TextInput
                        style={styles.input}
                        value={message}
                        onChangeText={setMessage}
                        placeholder="What's on your mind?"
                        placeholderTextColor="rgba(255,255,255,0.3)"
                        multiline
                        autoFocus
                        maxLength={MAX_LENGTH}
                    />
                    <Pressable
                        style={[styles.send, !message.trim() && styles.sendDisabled]}
                        disabled={!message.trim() || sending}
                        onPress={send}
                    >
                        {sending
                            ? <ActivityIndicator color="#fff" />
                            : <BoldText style={styles.sendText}>Send</BoldText>}
                    </Pressable>
                    <Pressable style={styles.cancel} onPress={onClose}>
                        <Text style={styles.cancelText}>Cancel</Text>
                    </Pressable>
                </View>
            </KeyboardAvoidingView>
        </Modal>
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
        marginBottom: 6,
    },
    help: {
        fontSize: 13,
        color: 'rgba(255,255,255,0.55)',
        marginBottom: 12,
    },
    input: {
        backgroundColor: 'rgba(255,255,255,0.07)',
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 14,
        color: '#fff',
        minHeight: 120,
        textAlignVertical: 'top',
    },
    send: {
        backgroundColor: '#FF2400',
        borderRadius: 10,
        paddingVertical: 13,
        alignItems: 'center',
        marginTop: 12,
    },
    sendDisabled: {
        opacity: 0.4,
    },
    sendText: {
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
