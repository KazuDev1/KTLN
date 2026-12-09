import { loadAsync } from 'expo-font';
import type { TextStyle } from 'react-native';

export const FONT_OPTIONS = [
  { id: 'roboto', label: 'Roboto', weights: {
    '400': 'Roboto_400Regular',
    '500': 'Roboto_500Medium',
    '600': 'Roboto_600SemiBold',
    '700': 'Roboto_700Bold',
  } },
  { id: 'inter', label: 'Inter', weights: {
    '400': 'Inter_400Regular',
    '500': 'Inter_500Medium',
    '600': 'Inter_600SemiBold',
    '700': 'Inter_700Bold',
  } },
  { id: 'noto-sans', label: 'Noto Sans', weights: {
    '400': 'NotoSans_400Regular',
    '500': 'NotoSans_500Medium',
    '600': 'NotoSans_600SemiBold',
    '700': 'NotoSans_700Bold',
  } },
  { id: 'be-vietnam-pro', label: 'Be Vietnam Pro', weights: {
    '400': 'BeVietnamPro_400Regular',
    '500': 'BeVietnamPro_500Medium',
    '600': 'BeVietnamPro_600SemiBold',
    '700': 'BeVietnamPro_700Bold',
  } },
  { id: 'lora', label: 'Lora', weights: {
    '400': 'Lora_400Regular',
    '500': 'Lora_500Medium',
    '600': 'Lora_600SemiBold',
    '700': 'Lora_700Bold',
  } },
  { id: 'playfair-display', label: 'Playfair Display', weights: {
    '400': 'PlayfairDisplay_400Regular',
    '500': 'PlayfairDisplay_500Medium',
    '600': 'PlayfairDisplay_600SemiBold',
    '700': 'PlayfairDisplay_700Bold',
  } },
  { id: 'merriweather', label: 'Merriweather', weights: {
    '400': 'Merriweather_400Regular',
    '500': 'Merriweather_500Medium',
    '600': 'Merriweather_600SemiBold',
    '700': 'Merriweather_700Bold',
  } },
  { id: 'nunito', label: 'Nunito', weights: {
    '400': 'Nunito_400Regular',
    '500': 'Nunito_500Medium',
    '600': 'Nunito_600SemiBold',
    '700': 'Nunito_700Bold',
  } },
  { id: 'barlow-condensed', label: 'Barlow Condensed', weights: {
    '400': 'BarlowCondensed_400Regular',
    '500': 'BarlowCondensed_500Medium',
    '600': 'BarlowCondensed_600SemiBold',
    '700': 'BarlowCondensed_700Bold',
  } },
  { id: 'josefin-sans', label: 'Josefin Sans', weights: {
    '400': 'JosefinSans_400Regular',
    '500': 'JosefinSans_500Medium',
    '600': 'JosefinSans_600SemiBold',
    '700': 'JosefinSans_700Bold',
  } },
] as const;
export type FontId = typeof FONT_OPTIONS[number]['id'];
export type FontPreference = FontId | 'system';

const FONT_ASSETS = {
  Roboto_400Regular: require('../../assets/fonts/roboto/Roboto_400Regular.ttf'),
  Roboto_500Medium: require('../../assets/fonts/roboto/Roboto_500Medium.ttf'),
  Roboto_600SemiBold: require('../../assets/fonts/roboto/Roboto_600SemiBold.ttf'),
  Roboto_700Bold: require('../../assets/fonts/roboto/Roboto_700Bold.ttf'),
  Inter_400Regular: require('../../assets/fonts/inter/Inter_400Regular.ttf'),
  Inter_500Medium: require('../../assets/fonts/inter/Inter_500Medium.ttf'),
  Inter_600SemiBold: require('../../assets/fonts/inter/Inter_600SemiBold.ttf'),
  Inter_700Bold: require('../../assets/fonts/inter/Inter_700Bold.ttf'),
  NotoSans_400Regular: require('../../assets/fonts/noto-sans/NotoSans_400Regular.ttf'),
  NotoSans_500Medium: require('../../assets/fonts/noto-sans/NotoSans_500Medium.ttf'),
  NotoSans_600SemiBold: require('../../assets/fonts/noto-sans/NotoSans_600SemiBold.ttf'),
  NotoSans_700Bold: require('../../assets/fonts/noto-sans/NotoSans_700Bold.ttf'),
  BeVietnamPro_400Regular: require('../../assets/fonts/be-vietnam-pro/BeVietnamPro_400Regular.ttf'),
  BeVietnamPro_500Medium: require('../../assets/fonts/be-vietnam-pro/BeVietnamPro_500Medium.ttf'),
  BeVietnamPro_600SemiBold: require('../../assets/fonts/be-vietnam-pro/BeVietnamPro_600SemiBold.ttf'),
  BeVietnamPro_700Bold: require('../../assets/fonts/be-vietnam-pro/BeVietnamPro_700Bold.ttf'),
  Lora_400Regular: require('../../assets/fonts/lora/Lora_400Regular.ttf'),
  Lora_500Medium: require('../../assets/fonts/lora/Lora_500Medium.ttf'),
  Lora_600SemiBold: require('../../assets/fonts/lora/Lora_600SemiBold.ttf'),
  Lora_700Bold: require('../../assets/fonts/lora/Lora_700Bold.ttf'),
  PlayfairDisplay_400Regular: require('../../assets/fonts/playfair-display/PlayfairDisplay_400Regular.ttf'),
  PlayfairDisplay_500Medium: require('../../assets/fonts/playfair-display/PlayfairDisplay_500Medium.ttf'),
  PlayfairDisplay_600SemiBold: require('../../assets/fonts/playfair-display/PlayfairDisplay_600SemiBold.ttf'),
  PlayfairDisplay_700Bold: require('../../assets/fonts/playfair-display/PlayfairDisplay_700Bold.ttf'),
  Merriweather_400Regular: require('../../assets/fonts/merriweather/Merriweather_400Regular.ttf'),
  Merriweather_500Medium: require('../../assets/fonts/merriweather/Merriweather_500Medium.ttf'),
  Merriweather_600SemiBold: require('../../assets/fonts/merriweather/Merriweather_600SemiBold.ttf'),
  Merriweather_700Bold: require('../../assets/fonts/merriweather/Merriweather_700Bold.ttf'),
  Nunito_400Regular: require('../../assets/fonts/nunito/Nunito_400Regular.ttf'),
  Nunito_500Medium: require('../../assets/fonts/nunito/Nunito_500Medium.ttf'),
  Nunito_600SemiBold: require('../../assets/fonts/nunito/Nunito_600SemiBold.ttf'),
  Nunito_700Bold: require('../../assets/fonts/nunito/Nunito_700Bold.ttf'),
  BarlowCondensed_400Regular: require('../../assets/fonts/barlow-condensed/BarlowCondensed_400Regular.ttf'),
  BarlowCondensed_500Medium: require('../../assets/fonts/barlow-condensed/BarlowCondensed_500Medium.ttf'),
  BarlowCondensed_600SemiBold: require('../../assets/fonts/barlow-condensed/BarlowCondensed_600SemiBold.ttf'),
  BarlowCondensed_700Bold: require('../../assets/fonts/barlow-condensed/BarlowCondensed_700Bold.ttf'),
  JosefinSans_400Regular: require('../../assets/fonts/josefin-sans/JosefinSans_400Regular.ttf'),
  JosefinSans_500Medium: require('../../assets/fonts/josefin-sans/JosefinSans_500Medium.ttf'),
  JosefinSans_600SemiBold: require('../../assets/fonts/josefin-sans/JosefinSans_600SemiBold.ttf'),
  JosefinSans_700Bold: require('../../assets/fonts/josefin-sans/JosefinSans_700Bold.ttf'),
};

export function loadFontFamily(font: FontId): Promise<void[]> {
  const weights = FONT_OPTIONS.find(option => option.id === font)!.weights;
  return Promise.all(Object.values(weights).map(name => loadAsync(name, FONT_ASSETS[name])));
}

export function loadFontPreview(font: FontId): Promise<void> {
  const name = FONT_OPTIONS.find(option => option.id === font)!.weights['500'];
  return loadAsync(name, FONT_ASSETS[name]);
}

export function fontForWeight(font: FontId, weight: TextStyle['fontWeight'] = '400'): string {
  const numeric = weight === 'bold' ? 700 : weight === 'normal' ? 400 : Number(weight);
  const mapped = numeric >= 700 ? '700' : numeric >= 600 ? '600' : numeric >= 500 ? '500' : '400';
  return FONT_OPTIONS.find(option => option.id === font)!.weights[mapped];
}
