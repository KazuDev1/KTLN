import { Check } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useI18n } from '@/i18n/i18n-provider';
import { FONT_OPTIONS, fontForWeight, loadFontPreview, type FontId, type FontPreference } from '@/theme/fonts';
import { useAppTheme } from '@/theme/theme-provider';

export function FontPicker({ showTitle = true }: { showTitle?: boolean } = {}) {
  const { font, setFont, theme } = useAppTheme();
  const { locale } = useI18n();
  const [previews, setPreviews] = useState<FontId[]>([]);

  useEffect(() => {
    let active = true;
    const loadPreview = async (id: FontId) => {
      try {
        await loadFontPreview(id);
        if (active) setPreviews((current) => [...current, id]);
      } catch {
        // The font name remains readable with the active app font.
      }
    };
    for (const { id } of FONT_OPTIONS) void loadPreview(id);
    return () => { active = false; };
  }, []);

  const options: { id: FontPreference; label: string }[] = [
    { id: 'system', label: locale === 'vi' ? 'Hệ thống' : 'System' },
    ...FONT_OPTIONS,
  ];

  return (
    <View style={{ gap: 8, marginTop: showTitle ? 14 : 0, width: '100%' }}>
      {showTitle ? <AppText variant="bodyStrong">{locale === 'vi' ? 'Phông chữ' : 'Font'}</AppText> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {options.map(({ id, label }) => {
          const selected = id === font;
          const fontFamily = id !== 'system' && previews.includes(id) ? fontForWeight(id, '500') : undefined;

          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => setFont(id)}
              style={{
                alignItems: 'center',
                backgroundColor: selected ? theme.primaryLight : theme.surfaceSecondary,
                borderColor: selected ? theme.primary : theme.border,
                borderRadius: 9,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 4,
                minHeight: 34,
                paddingHorizontal: 10,
              }}
            >
              {selected ? <Check color={theme.primary} size={13} strokeWidth={2.5} /> : null}
              <AppText
                color={selected ? 'primary' : 'foreground'}
                style={[{ fontSize: 13, lineHeight: 17 }, fontFamily ? { fontFamily, fontWeight: 'normal' } : { fontWeight: selected ? '600' : '500' }]}
              >
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
