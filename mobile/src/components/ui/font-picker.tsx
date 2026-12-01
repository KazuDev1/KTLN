import { Check } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useI18n } from '@/i18n/i18n-provider';
import { FONT_OPTIONS, fontForWeight, type FontPreference } from '@/theme/fonts';
import { useAppTheme } from '@/theme/theme-provider';

export function FontPicker() {
  const { font, fontsLoaded, setFont, theme } = useAppTheme();
  const { locale } = useI18n();
  const options: { id: FontPreference; label: string }[] = [
    { id: 'system', label: locale === 'vi' ? 'Mặc định' : 'Default' },
    ...FONT_OPTIONS,
  ];

  return (
    <View style={{ gap: 8, marginTop: 14, width: '100%' }}>
      <AppText variant="bodyStrong">{locale === 'vi' ? 'Phông chữ' : 'Font'}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map(({ id, label }) => {
          const selected = id === font;
          const disabled = id !== 'system' && !fontsLoaded;
          const fontFamily = id !== 'system' && fontsLoaded ? fontForWeight(id, '500') : undefined;

          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled }}
              disabled={disabled}
              onPress={() => setFont(id)}
              style={{
                alignItems: 'center',
                backgroundColor: selected ? theme.primaryLight : theme.input,
                borderColor: selected ? theme.primary : theme.border,
                borderRadius: 10,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 5,
                minHeight: 38,
                opacity: disabled ? 0.5 : 1,
                paddingHorizontal: 10,
              }}
            >
              {selected ? <Check color={theme.primary} size={14} /> : null}
              <AppText color={selected ? 'primary' : 'foreground'} variant="label" style={fontFamily ? { fontFamily, fontWeight: 'normal' } : undefined}>
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
