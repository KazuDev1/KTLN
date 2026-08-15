import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { typography } from '@/theme/tokens';

export function StyledCard({ title, subtitle, icon, children, rightAction, onHeaderPress }: any) {
  const theme = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.input,
        borderColor: theme.border,
        borderRadius: 16,
        borderWidth: 1,
        paddingHorizontal: 10,
        paddingTop: 12,
        paddingBottom: children ? 4 : 12,
        width: '100%',
      }}
    >
      <TouchableOpacity
        activeOpacity={onHeaderPress ? 0.7 : 1}
        disabled={!onHeaderPress}
        onPress={onHeaderPress}
        style={{ alignItems: 'center', flexDirection: 'row', marginBottom: children ? 12 : 0 }}
      >
        <View style={{ backgroundColor: '#EFF6FF', borderRadius: 10, marginRight: 12, padding: 4 }}>
          {icon}
        </View>
        <View style={{ flex: 1 }}>
          <AppText style={{ fontSize: typography.fontSize.base, fontWeight: '700' }} variant="bodyStrong">
            {title}
          </AppText>
          {subtitle && (
            <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.sm }} variant="caption">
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
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8, flex: 1, alignItems: 'center', marginRight: 8 }}>
          {icon}
          <View style={{ flex: 1 }}>
            <AppText color="mutedForeground" numberOfLines={1} style={{ fontSize: typography.fontSize.sm }} variant="body">
              {label}
            </AppText>
            {labelSubtitle && <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, marginTop: 2 }}>{labelSubtitle}</AppText>}
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <AppText style={[{ color: theme.foreground, fontSize: typography.fontSize.sm, fontWeight: '600', textAlign: 'right' }, valueStyle]} variant="bodyStrong">
            {value}
          </AppText>
          {valueSubtitle && <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, marginTop: 2, textAlign: 'right' }}>{valueSubtitle}</AppText>}
        </View>
      </View>
      {!isLast && <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />}
    </View>
  );
}
