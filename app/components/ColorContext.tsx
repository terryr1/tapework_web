import React, { createContext, useCallback, useContext, useState } from 'react';
import ImageColors from 'react-native-image-colors';

interface ColorContextType {
    accentColor: string;
    updateAccentColor: (imageUri: any) => Promise<void>;
}

const ColorContext = createContext<ColorContextType>({
    accentColor: '#1a1a1a',
    updateAccentColor: async () => { },
});

const adjustColorVibrancy = (hex: string) => {
    hex = hex.replace('#', '');

    let r = parseInt(hex.substring(0, 2), 16) / 255;
    let g = parseInt(hex.substring(2, 4), 16) / 255;
    let b = parseInt(hex.substring(4, 6), 16) / 255;

    // Convert RGB to HSL
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h, s, l = (max + min) / 2;

    if (max === min) {
        h = s = 0; // achromatic
    } else {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);

        switch (max) {
            case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
            case g: h = ((b - r) / d + 2) / 6; break;
            case b: h = ((r - g) / d + 4) / 6; break;
        }
    }

    // Boost saturation to 0.7-0.9 range (high saturation like your examples)
    s = Math.max(0.7, Math.min(0.9, s * 1.5));

    // Adjust lightness to 0.45-0.55 range (medium brightness, not too dark)
    l = Math.max(0.45, Math.min(0.55, l));

    // Convert HSL back to RGB
    let r2, g2, b2;

    if (s === 0) {
        r2 = g2 = b2 = l;
    } else {
        const hue2rgb = (p: number, q: number, t: number) => {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        };

        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;

        r2 = hue2rgb(p, q, h + 1 / 3);
        g2 = hue2rgb(p, q, h);
        b2 = hue2rgb(p, q, h - 1 / 3);
    }

    // Convert back to hex
    const toHex = (x: number) => {
        const hex = Math.round(x * 255).toString(16);
        return hex.length === 1 ? '0' + hex : hex;
    };

    return `#${toHex(r2)}${toHex(g2)}${toHex(b2)}`;
};

export const ColorProvider = ({ children }: { children: React.ReactNode }) => {
    const [accentColor, setAccentColor] = useState('#1a1a1a');
    const [colorCache, setColorCache] = useState<Map<string, string>>(new Map());

    const updateAccentColor = useCallback(async (imageUri: any) => {
        const cacheKey = typeof imageUri === 'string' ? imageUri : JSON.stringify(imageUri);

        // Check cache first
        if (colorCache.has(cacheKey)) {
            setAccentColor(colorCache.get(cacheKey)!);
            return;
        }

        try {
            const result = await ImageColors.getColors(imageUri, {
                fallback: '#1a1a1a',
                cache: true,
                key: cacheKey,
            });

            let dominantColor;

            if (result.platform === 'android') {
                dominantColor = result.dominant;
            } else if (result.platform === 'ios') {
                dominantColor = result.background;
            }

            const vibrantColor = dominantColor as string; //adjustColorVibrancy(dominantColor as string);

            // Update cache
            setColorCache(prev => new Map(prev).set(cacheKey, vibrantColor));
            setAccentColor(vibrantColor);
        } catch (error) {
            console.error('Error extracting color:', error);
            setAccentColor('#1a1a1a');
        }
    }, [colorCache]);

    return (
        <ColorContext.Provider value={{ accentColor, updateAccentColor }}>
            {children}
        </ColorContext.Provider>
    );
};

export const useAccentColor = () => useContext(ColorContext);