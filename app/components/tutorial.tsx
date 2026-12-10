import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsFocused } from '@react-navigation/native';
import { getAuth } from 'firebase/auth';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Dimensions, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BoldText, Text } from './text';

/**
 * First-time tips, one page at a time: the first time someone signed in
 * opens the feed, an artist page or the recorder, that page dims and walks
 * through its controls one by one, with a highlight around each.
 *
 * Usage: wrap a page in <TutorialProvider page=... steps=...>. Controls
 * that a step points at call useTutorialTarget(id) and put the returned ref
 * on their View (outside a provider it does nothing, so shared components
 * like the player controls can always call it).
 *
 * Each page's walkthrough shows once per account on this phone.
 */

export type TutorialStep = {
    // The control to highlight (a useTutorialTarget id). None: a centered card.
    target?: string;
    // A circle instead of a rounded rectangle (the reel, the record button)
    round?: boolean;
    title: string;
    body: string;
};

type Rect = { x: number; y: number; width: number; height: number };
type Registry = Map<string, React.RefObject<View | null>>;

const TutorialContext = createContext<Registry | null>(null);

// Bump to show every walkthrough again (e.g. after the tips change a lot)
const STORAGE_VERSION = 'v3';
const storageKey = (page: string, uid: string) => `tutorial.${STORAGE_VERSION}.${page}.${uid}`;
// Let the page finish laying out (and its art load) before measuring
const SHOW_DELAY_MS = 800;
// Space between the highlight and the control it's around
const HOLE_PADDING = 8;
const CARD_GAP = 14;
// Roughly a card's height, to decide whether it fits above or below
const CARD_HEIGHT_ESTIMATE = 180;

/** A ref for a control a tutorial step can point at */
export function useTutorialTarget(id: string) {
    const registry = useContext(TutorialContext);
    const ref = useRef<View>(null);
    useEffect(() => {
        if (!registry) return;
        registry.set(id, ref);
        return () => {
            if (registry.get(id) === ref) registry.delete(id);
        };
    }, [registry, id]);
    return ref;
}

const measure = (registry: Registry, id?: string) =>
    new Promise<Rect | null>((resolve) => {
        const view = id ? registry.get(id)?.current : null;
        if (!view) return resolve(null);
        view.measureInWindow((x, y, width, height) => {
            resolve(width > 0 && height > 0 ? { x, y, width, height } : null);
        });
    });

type ProviderProps = {
    // Which walkthrough this is (each is shown once)
    page: string;
    steps: TutorialStep[];
    // False until the page has what the steps point at (e.g. a song loaded)
    ready?: boolean;
    children: React.ReactNode;
};

export function TutorialProvider({ page, steps, ready = true, children }: ProviderProps) {
    const registry = useRef<Registry>(new Map()).current;
    const isFocused = useIsFocused();
    const [step, setStep] = useState(-1); // -1: not showing
    const [rect, setRect] = useState<Rect | null>(null);
    const uid = getAuth().currentUser?.uid;

    useEffect(() => {
        if (!isFocused || !ready || !uid || steps.length === 0) return;
        let cancelled = false;
        const timer = setTimeout(async () => {
            const seen = await AsyncStorage.getItem(storageKey(page, uid)).catch(() => '1');
            if (cancelled || seen) return;
            setRect(await measure(registry, steps[0].target));
            if (!cancelled) setStep(0);
        }, SHOW_DELAY_MS);
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [isFocused, ready, uid, page]);

    const finish = () => {
        setStep(-1);
        if (uid) AsyncStorage.setItem(storageKey(page, uid), '1').catch(() => { });
    };

    const next = async () => {
        const n = step + 1;
        if (n >= steps.length) return finish();
        // Measured again, in case something moved
        setRect(await measure(registry, steps[n].target));
        setStep(n);
    };

    return (
        <TutorialContext.Provider value={registry}>
            {children}
            {step >= 0 && (
                <TutorialOverlay
                    step={steps[step]}
                    index={step}
                    count={steps.length}
                    rect={rect}
                    onNext={next}
                    onSkip={finish}
                />
            )}
        </TutorialContext.Provider>
    );
}

function TutorialOverlay({ step, index, count, rect, onNext, onSkip }: {
    step: TutorialStep;
    index: number;
    count: number;
    rect: Rect | null;
    onNext: () => void;
    onSkip: () => void;
}) {
    const { width: screenW, height: screenH } = Dimensions.get('window');
    const insets = useSafeAreaInsets();
    const last = index === count - 1;

    // The highlight: the control plus a little room, kept on screen
    const hole = rect && {
        x: Math.max(rect.x - HOLE_PADDING, 4),
        y: Math.max(rect.y - HOLE_PADDING, 4),
        width: Math.min(rect.width + HOLE_PADDING * 2, screenW - 8),
        height: rect.height + HOLE_PADDING * 2,
    };

    // The card goes below the highlight if it fits, else above, else over
    // the bottom of it (a highlight that fills most of the screen)
    let cardPosition: object = { top: screenH / 2 - CARD_HEIGHT_ESTIMATE / 2 };
    if (hole) {
        const below = hole.y + hole.height + CARD_GAP;
        const roomBelow = screenH - insets.bottom - below;
        const roomAbove = hole.y - CARD_GAP - insets.top;
        if (roomBelow >= CARD_HEIGHT_ESTIMATE) cardPosition = { top: below };
        else if (roomAbove >= CARD_HEIGHT_ESTIMATE) cardPosition = { bottom: screenH - hole.y + CARD_GAP };
        else cardPosition = { top: Math.max(hole.y + hole.height - CARD_HEIGHT_ESTIMATE - CARD_GAP, insets.top) };
    }

    return (
        <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={onSkip}>
            <View style={StyleSheet.absoluteFill}>
                {hole ? (
                    <>
                        {/* Dimmed everywhere except the highlight */}
                        <View style={[styles.dim, { left: 0, right: 0, top: 0, height: hole.y }]} />
                        <View style={[styles.dim, { left: 0, right: 0, top: hole.y + hole.height, bottom: 0 }]} />
                        <View style={[styles.dim, { left: 0, width: hole.x, top: hole.y, height: hole.height }]} />
                        <View style={[styles.dim, { left: hole.x + hole.width, right: 0, top: hole.y, height: hole.height }]} />
                        <View
                            pointerEvents="none"
                            style={[
                                styles.ring,
                                { left: hole.x, top: hole.y, width: hole.width, height: hole.height },
                                step.round && { borderRadius: Math.max(hole.width, hole.height) / 2 },
                            ]}
                        />
                    </>
                ) : (
                    <View style={[styles.dim, StyleSheet.absoluteFill]} />
                )}

                <View style={[styles.card, cardPosition]}>
                    <BoldText style={styles.title}>{step.title}</BoldText>
                    <Text style={styles.body}>{step.body}</Text>
                    <View style={styles.footer}>
                        <View style={styles.dots}>
                            {Array.from({ length: count }).map((_, i) => (
                                <View key={i} style={[styles.dot, i === index && styles.dotActive]} />
                            ))}
                        </View>
                        <View style={styles.buttons}>
                            {!last && (
                                <Pressable onPress={onSkip} hitSlop={10}>
                                    <Text style={styles.skip}>Skip</Text>
                                </Pressable>
                            )}
                            <Pressable onPress={onNext} hitSlop={10}>
                                <BoldText style={styles.next}>{last ? 'Got it' : 'Next'}</BoldText>
                            </Pressable>
                        </View>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    dim: {
        position: 'absolute',
        backgroundColor: 'rgba(0,0,0,0.75)',
    },
    ring: {
        position: 'absolute',
        borderRadius: 14,
        borderWidth: 2,
        borderColor: 'rgba(255,255,255,0.9)',
    },
    // Solid white, like the feed menu
    card: {
        position: 'absolute',
        left: '7.5%',
        right: '7.5%',
        backgroundColor: '#fff',
        borderRadius: 16,
        padding: 18,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.35,
        shadowRadius: 16,
        elevation: 12,
    },
    title: {
        color: '#111',
        fontSize: 18,
        fontFamily: 'Quicksand_600SemiBold',
        marginBottom: 6,
    },
    body: {
        color: 'rgba(0,0,0,0.7)',
        fontSize: 15,
        lineHeight: 21,
    },
    footer: {
        marginTop: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    dots: {
        flexDirection: 'row',
        gap: 6,
    },
    dot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: 'rgba(0,0,0,0.15)',
    },
    dotActive: {
        backgroundColor: '#FF2400',
    },
    buttons: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 22,
    },
    skip: {
        color: 'rgba(0,0,0,0.45)',
        fontSize: 15,
    },
    next: {
        color: '#FF2400',
        fontSize: 16,
    },
});
