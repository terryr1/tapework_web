import Color from 'color';
import React, { createContext, useCallback, useContext, useState } from 'react';
import { ImageSourcePropType } from 'react-native';
import ImageColors from 'react-native-image-colors';
import { getLuminance } from '../constants';

interface ColorContextType {
    accentColor: string;
    textColor: string;
    updateAccentColor: (imageUri: ImageSourcePropType) => Promise<void>;
}

const ColorContext = createContext<ColorContextType>({
    accentColor: '#1a1a1a',
    updateAccentColor: async () => { },
    textColor: 'black'
});

export const ColorProvider = ({ children }: { children: React.ReactNode }) => {
    const [accentColor, setAccentColor] = useState('#1a1a1a');
    const [textColor, setTextColor] = useState('black');
    const [colorCache, setColorCache] = useState<Map<string, string>>(new Map());

    const updateAccentColor = useCallback(async (imageUri: any) => {
        console.log("UPDATING ACCENT COLOR");
        const cacheKey = typeof imageUri === 'string' ? imageUri : JSON.stringify(imageUri);

        // Check cache first
        if (colorCache.has(cacheKey)) {
            setAccentColor(colorCache.get(cacheKey)!);
            return;
        }

        try {

            console.log(`Extracting colors from image URI: ${imageUri}`);

            const result = await ImageColors.getColors(imageUri, {
                fallback: '#1a1a1a',
                cache: true,
                key: cacheKey,
            });

            let dominantColor;

            if (result.platform === 'android') {
                dominantColor = result.dominant;
            } else if (result.platform === 'ios') {
                dominantColor = getLuminance(result.background) > getLuminance(result.primary) ? result.background : result.primary;
            }

            const vibrantColor = Color(dominantColor as string).saturate(0).hex();
            console.log(vibrantColor);

            // Update cache
            setColorCache(prev => new Map(prev).set(cacheKey, vibrantColor));
            setAccentColor(vibrantColor);
            setTextColor(getLuminance(vibrantColor) > 150 ? 'black' : 'white');
        } catch (error) {
            console.error('Error extracting color:', error);
            setAccentColor('#1a1a1a');
        }
    }, [colorCache]);

    return (
        <ColorContext.Provider value={{ accentColor, updateAccentColor, textColor }}>
            {children}
        </ColorContext.Provider>
    );
};

export const useAccentColor = () => useContext(ColorContext);