import { getAuth } from 'firebase/auth';
import { api } from '@/services/env';
import React, { useEffect, useState } from 'react';
import {
    ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView,
    StyleSheet, TextInput, View,
} from 'react-native';
import { MaterialSymbol } from './materialSymbols';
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

// What a copyright claim has to state (DMCA-style), in the order shown
const STATEMENTS = [
    { key: 'ownerOrAgent', text: 'I own the copyright, or I am authorized to act for the owner.' },
    { key: 'goodFaith', text: 'I believe in good faith that this use is not authorized by the owner or the law.' },
    { key: 'accurate', text: 'The information in this report is accurate.' },
] as const;

type StatementKey = typeof STATEMENTS[number]['key'];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ReportModal({ visible, onClose, compositeId }: Props) {
    const auth = getAuth();
    // 'choose': the list of reasons; 'copyright': the claim form
    const [step, setStep] = useState<'choose' | 'copyright'>('choose');
    const [sending, setSending] = useState(false);
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [originalWork, setOriginalWork] = useState('');
    const [checked, setChecked] = useState<Record<StatementKey, boolean>>({
        ownerOrAgent: false, goodFaith: false, accurate: false,
    });

    // Each time it opens: start at the reasons, with the signed-in email filled in
    useEffect(() => {
        if (!visible) return;
        setStep('choose');
        setSending(false);
        setName('');
        setEmail(auth.currentUser?.email ?? '');
        setOriginalWork('');
        setChecked({ ownerOrAgent: false, goodFaith: false, accurate: false });
    }, [visible]);

    const copyrightReady =
        name.trim().length > 0 &&
        EMAIL.test(email.trim()) &&
        originalWork.trim().length >= 10 &&
        STATEMENTS.every((s) => checked[s.key]);

    const submit = async (reason: string, details?: object) => {
        const user = auth.currentUser;
        if (!user || sending) return;
        setSending(true);
        try {
            const idToken = await user.getIdToken();
            const res = await fetch(api('/report-content'), {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${idToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ compositeId, reason, ...(details ? { details } : {}) }),
            });
            if (!res.ok) {
                const message = res.status === 400 ? await res.text() : 'Please try again.';
                Alert.alert("Couldn't send the report", message);
                return;
            }
            onClose();
            if (reason === 'copyright') {
                Alert.alert('Copyright report sent', "We'll review it and may contact you at the email you gave.");
            } else if (reason !== 'not_interested') {
                Alert.alert('Reported', "Thank you. We'll review this content.");
            }
        } catch (e) {
            console.error('Report error', e);
            Alert.alert("Couldn't send the report", 'Please check your connection and try again.');
        } finally {
            setSending(false);
        }
    };

    const submitCopyright = () => submit('copyright', {
        claimantName: name.trim(),
        claimantEmail: email.trim(),
        originalWork: originalWork.trim(),
        ...checked,
    });

    return (
        <Modal
            animationType="slide"
            transparent
            visible={visible}
            onRequestClose={onClose}
        >
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <Pressable style={styles.backdrop} onPress={onClose} />
                <View style={styles.sheet}>
                    <View style={styles.handle} />
                    {step === 'choose' ? (
                        <>
                            <BoldText style={styles.title}>Report content</BoldText>
                            {reportOptions.map(opt => (
                                <Pressable
                                    key={opt.reason}
                                    style={styles.option}
                                    disabled={sending}
                                    onPress={() => opt.reason === 'copyright' ? setStep('copyright') : submit(opt.reason)}
                                >
                                    <Text style={styles.optionText}>{opt.label}</Text>
                                </Pressable>
                            ))}
                        </>
                    ) : (
                        <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 520 }}>
                            <BoldText style={styles.title}>Copyright report</BoldText>
                            <Text style={styles.help}>
                                Tell us who owns the work and where the original is, so we can check it.
                            </Text>

                            <Text style={styles.label}>Your full name</Text>
                            <TextInput
                                style={styles.input}
                                value={name}
                                onChangeText={setName}
                                placeholder="Name"
                                placeholderTextColor="rgba(255,255,255,0.3)"
                                autoComplete="name"
                                textContentType="name"
                            />

                            <Text style={styles.label}>Email we can reach you at</Text>
                            <TextInput
                                style={styles.input}
                                value={email}
                                onChangeText={setEmail}
                                placeholder="you@example.com"
                                placeholderTextColor="rgba(255,255,255,0.3)"
                                keyboardType="email-address"
                                autoCapitalize="none"
                                autoComplete="email"
                                textContentType="emailAddress"
                            />

                            <Text style={styles.label}>The original work</Text>
                            <TextInput
                                style={[styles.input, styles.multiline]}
                                value={originalWork}
                                onChangeText={setOriginalWork}
                                placeholder="A link to the original (Spotify, YouTube, your site), or its title, artist and release"
                                placeholderTextColor="rgba(255,255,255,0.3)"
                                multiline
                                maxLength={2000}
                            />

                            {STATEMENTS.map((s) => (
                                <Pressable
                                    key={s.key}
                                    style={styles.statement}
                                    onPress={() => setChecked((c) => ({ ...c, [s.key]: !c[s.key] }))}
                                    accessibilityRole="checkbox"
                                    accessibilityState={{ checked: checked[s.key] }}
                                >
                                    <MaterialSymbol
                                        name="check_box"
                                        size={22}
                                        color={checked[s.key] ? '#FF2400' : 'rgba(255,255,255,0.5)'}
                                        filled={checked[s.key]}
                                    />
                                    <Text style={styles.statementText}>{s.text}</Text>
                                </Pressable>
                            ))}

                            <Pressable
                                style={[styles.send, !copyrightReady && styles.sendDisabled]}
                                disabled={!copyrightReady || sending}
                                onPress={submitCopyright}
                            >
                                {sending
                                    ? <ActivityIndicator color="#fff" />
                                    : <BoldText style={styles.sendText}>Send report</BoldText>}
                            </Pressable>
                        </ScrollView>
                    )}
                    <Pressable style={styles.cancel} onPress={step === 'copyright' ? () => setStep('choose') : onClose}>
                        <Text style={styles.cancelText}>{step === 'copyright' ? 'Back' : 'Cancel'}</Text>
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
        marginBottom: 12,
    },
    help: {
        fontSize: 13,
        color: 'rgba(255,255,255,0.55)',
        marginBottom: 12,
    },
    label: {
        fontSize: 12,
        color: 'rgba(255,255,255,0.5)',
        marginBottom: 6,
        marginTop: 6,
    },
    input: {
        backgroundColor: 'rgba(255,255,255,0.07)',
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        fontSize: 14,
        color: '#fff',
        marginBottom: 6,
    },
    multiline: {
        minHeight: 72,
        textAlignVertical: 'top',
    },
    statement: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        paddingVertical: 8,
    },
    statementText: {
        flex: 1,
        fontSize: 13,
        color: 'rgba(255,255,255,0.85)',
        marginTop: 2,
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
