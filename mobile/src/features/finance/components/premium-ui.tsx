import { modernBankingColors, typography } from '@/theme/tokens';
import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';

export function StyledCard({ title, subtitle, icon, children, rightAction, onHeaderPress, titleStyle, subtitleStyle }: any) {
  const theme = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.input,
        borderColor: theme.border,
        borderRadius: 14,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingTop: 10,
        paddingBottom: children ? 4 : 10,
        width: '100%',
      }}
    >
      <TouchableOpacity
        activeOpacity={onHeaderPress ? 0.7 : 1}
        disabled={!onHeaderPress}
        onPress={onHeaderPress}
        style={{ alignItems: 'center', flexDirection: 'row', marginBottom: children ? 8 : 0 }}
      >
        <View style={{ backgroundColor: modernBankingColors.primaryLight, borderRadius: 8, marginRight: 10, padding: 4 }}>
          {icon}
        </View>
        <View style={{ flex: 1 }}>
          <AppText style={[{ fontSize: 13.5, fontWeight: '700' }, titleStyle]} variant="bodyStrong">
            {title}
          </AppText>
          {subtitle && (
            <AppText color="mutedForeground" style={[{ fontSize: 11 }, subtitleStyle]} variant="caption">
              {subtitle}
            </AppText>
          )}
        </View>
        {rightAction}
      </TouchableOpacity>
      {children ? (
        <>
          <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />
          <View>{children}</View>
        </>
      ) : null}
    </View>
  );
}

export function StyledRow({ icon, label, labelSubtitle, value, valueSubtitle, isLast, valueStyle }: any) {
  const theme = useTheme();
  return (
    <View>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6.5 }}>
        <View style={{ flexDirection: 'row', gap: 6, flex: 1, alignItems: 'center', marginRight: 8 }}>
          {icon}
          <View style={{ flex: 1 }}>
            <AppText color="mutedForeground" numberOfLines={1} style={{ fontSize: 12 }} variant="body">
              {label}
            </AppText>
            {labelSubtitle && <AppText color="mutedForeground" style={{ fontSize: 10.5, marginTop: 1 }}>{labelSubtitle}</AppText>}
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <AppText style={[{ color: theme.foreground, fontSize: 12, fontWeight: '600', textAlign: 'right' }, valueStyle]} variant="bodyStrong">
            {value}
          </AppText>
          {valueSubtitle && <AppText color="mutedForeground" style={{ fontSize: 10.5, marginTop: 1, textAlign: 'right' }}>{valueSubtitle}</AppText>}
        </View>
      </View>
      {!isLast && <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />}
    </View>
  );
}
