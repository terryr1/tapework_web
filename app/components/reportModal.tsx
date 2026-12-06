import { getAuth } from 'firebase/auth';
import React from 'react';
import { Alert, Modal, Pressable, StyleSheet, View } from 'react-native';
import { BoldText, Text } from './text';

type Props = {
    visible: boolean;
    onClose: () => void;
    compositeId: string;
};

const reportOptions = [
    { label: '🚩 Report copyright violation', reason: 'copyright' },
    { label: '⚠️ Report inappropriate content', reason: 'inappropriate' },
    { label: '🔇 Not interested in this artist', reason: 'not_interested' },
];

export default function ReportModal({ visible, onClose, compositeId }: Props) {
    const auth = getAuth();

    const submit = async (reason: string) => {
        const user = auth.currentUser;
        if (!user) return;
        try {
            const idToken = await user.getIdToken();
            await fetch('https://tapework-6sddqqy7.uc.gateway.dev/report-content', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${idToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ compositeId, reason }),
            });
            onClose();
            if (reason !== 'not_interested') {
                Alert.alert('Reported', "Thank you. We'll review this content.");
            }
        } catch (e) {
            console.error('Report error', e);
        }
    };

    return (
        <Modal
            animationType="slide"
            transparent
            visible={visible}
            onRequestClose={onClose}
        >
            <Pressable style={styles.backdrop} onPress={onClose} />
            <View style={styles.sheet}>
                <View style={styles.handle} />
                <BoldText style={styles.title}>Report content</BoldText>
                {reportOptions.map(opt => (
                    <Pressable key={opt.reason} style={styles.option} onPress={() => submit(opt.reason)}>
                        <Text style={styles.optionText}>{opt.label}</Text>
                    </Pressable>
                ))}
                <Pressable style={styles.cancel} onPress={onClose}>
                    <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>
            </View>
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
        marginBottom: 12,
    },
    option: {
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: '#2a2a2a',
    },
    optionText: {
        fontSize: 14,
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
