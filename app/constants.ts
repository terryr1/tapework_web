import { UPLOADS_BUCKET } from '@/services/env';
export const getLuminance = (color: string) => {
    let r, g, b;

    if (color.startsWith('#')) {
        // Hex format #RRGGBB or #RGB
        if (color.length === 7) {
            r = parseInt(color.substr(1, 2), 16);
            g = parseInt(color.substr(3, 2), 16);
            b = parseInt(color.substr(5, 2), 16);
        } else if (color.length === 4) {
            r = parseInt(color[1] + color[1], 16);
            g = parseInt(color[2] + color[2], 16);
            b = parseInt(color[3] + color[3], 16);
        }
    } else if (color.startsWith('rgb')) {
        // rgb(r, g, b) or rgba(r, g, b, a)
        const match = color.match(/\d+/g);
        if (match) {
            r = parseInt(match[0], 10);
            g = parseInt(match[1], 10);
            b = parseInt(match[2], 10);
        }
    }

    // Perceived brightness formula
    return (r * 299 + g * 587 + b * 114) / 1000;
}

export const addAlpha = (color: string, alpha: number): string => {
    // Clamp alpha between 0 and 1
    alpha = Math.max(0, Math.min(1, alpha));

    // Handle hex format (#RGB or #RRGGBB)
    if (color.startsWith('#')) {
        let hex = color.replace('#', '');

        // Convert 3-digit hex to 6-digit
        if (hex.length === 3) {
            hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
        }

        const r = parseInt(hex.substring(0, 2), 16);
        const g = parseInt(hex.substring(2, 4), 16);
        const b = parseInt(hex.substring(4, 6), 16);

        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    // Handle rgb() or rgba() format
    if (color.startsWith('rgb')) {
        const match = color.match(/\d+(\.\d+)?/g);
        if (match && match.length >= 3) {
            const r = match[0];
            const g = match[1];
            const b = match[2];
            return `rgba(${r}, ${g}, ${b}, ${alpha})`;
        }
    }

    // Handle named colors (basic fallback - convert to rgba)
    // For production, you might want a more comprehensive color name map
    const namedColors: { [key: string]: string } = {
        'white': 'rgba(255, 255, 255,',
        'black': 'rgba(0, 0, 0,',
        'red': 'rgba(255, 0, 0,',
        'green': 'rgba(0, 255, 0,',
        'blue': 'rgba(0, 0, 255,',
        // Add more as needed
    };

    const lowerColor = color.toLowerCase();
    if (namedColors[lowerColor]) {
        return `${namedColors[lowerColor]} ${alpha})`;
    }

    // Fallback: return as-is (shouldn't happen with valid colors)
    console.warn(`Unable to parse color: ${color}`);
    return color;
};

// One icon scale for the whole app, so header and control icons match
export const iconSize = {
    header: 24,   // header buttons (back, menu, profile, search, follow)
    control: 28,  // secondary transport controls (skip, add)
    record: 42,   // record button, between the controls and play
    play: 72,     // primary play / pause
};

export const primaryColor = "rgb(10,10,10)";
//colors rgb(249,220,92), rgb(97, 110, 228), #f3722c, #43aa8b,rgb(238, 233, 206), #e5501e, '#446a6e', #413035, rgb(50, 50, 50)
export const textColor = getLuminance(primaryColor) > 150 ? 'black' : 'white';

// A profile photo keeps the same URL when it changes, and the image cache
// (expo-image, memory + disk) keeps a URL's file forever. So every photo URL
// carries a version:
// - your own photo: when it last changed (the user doc's imageUpdatedAt, or
//   right after you upload), so a new photo shows at once;
// - other artists: today's date, so a changed photo shows by the next day
//   while the cache still makes repeat loads instant.
const imageVersions: Record<string, number> = {};

export const bumpImageVersion = (uid: string) => {
    imageVersions[uid] = Date.now();
}

/** Use a known "last changed" time for a user's photo */
export const setImageVersion = (uid: string, updatedAt: number | undefined) => {
    if (updatedAt && updatedAt > (imageVersions[uid] ?? 0)) {
        imageVersions[uid] = updatedAt;
    }
}

const today = () => {
    const d = new Date();
    return `${d.getFullYear()}${d.getMonth() + 1}${d.getDate()}`;
}

export const getImageUrl = (uid: string) => {
    const url = `https://storage.googleapis.com/${UPLOADS_BUCKET}/images/${uid}/${uid}.jpg`;
    const version = imageVersions[uid] ?? `d${today()}`;
    return `${url}?v=${version}`;
}