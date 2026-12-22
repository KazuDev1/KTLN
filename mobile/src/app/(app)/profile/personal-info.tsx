import { Calendar, Contact, Home, IdCard, Phone, Users } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui/app-text';
import { ProfileDetailLayout } from '@/features/finance/components/profile-detail-layout';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

function formatDob(dateStr?: string | null, fallback = 'Chưa cập nhật'): string {
  if (!dateStr) return fallback;
  const trimmed = dateStr.trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) return trimmed;
  const matchIso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (matchIso) {
    const [, yyyy, mm, dd] = matchIso;
    return `${dd}/${mm}/${yyyy}`;
  }
  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) {
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return trimmed;
}

export default function PersonalInfoScreen() {
  const theme = useTheme();
  const { t } = useI18n();
  const currentUser = useAuthStore(state => state.currentUser);
  const profile = useEkycStore(state => state.profile);
  const infoRows = [
    {
      icon: <Contact color={theme.foreground} size={16} />,
      label: t('profile.fullName'),
      value: profile?.fullName
        ? profile.fullName.toUpperCase()
        : currentUser?.fullName
          ? currentUser.fullName.toUpperCase()
          : t('profile.notUpdated'),
    },
    {
      icon: <Phone color={theme.foreground} size={16} />,
      label: t('profile.phoneNumber'),
      value: currentUser?.phoneNumber || t('profile.notUpdated'),
    },
    {
      icon: <IdCard color={theme.foreground} size={16} />,
      label: t('profile.citizenId'),
      value: profile?.citizenId || t('profile.notUpdated'),
    },
    {
      icon: <Calendar color={theme.foreground} size={16} />,
      label: t('profile.dateOfBirth'),
      value: formatDob(profile?.dateOfBirth, t('profile.notUpdated')),
    },
    {
      icon: <Users color={theme.foreground} size={16} />,
      label: t('profile.gender'),
      value: profile?.gender
        ? profile.gender === 'male' || profile.gender === 'MALE' || profile.gender === 'Nam'
          ? t('profile.male')
          : t('profile.female')
        : t('profile.notUpdated'),
    },
    {
      icon: <Home color={theme.foreground} size={16} />,
      label: t('profile.permanentAddress'),
      value: profile?.permanentAddress || t('profile.notUpdated'),
    },
  ];


  return (
    <ProfileDetailLayout title={t('profile.personalInfoTitle')}>
      {infoRows.map((item, index) => (
        <View key={item.label} style={[s.detail, { borderTopColor: theme.border }, !index && { borderTopWidth: 0 }]}>
          {item.icon}
          <View style={{ flex: 1, gap: 4 }}>
            <AppText variant="caption">{item.label}</AppText>
            <AppText selectable variant="bodyStrong">{item.value}</AppText>
          </View>
        </View>
      ))}
    </ProfileDetailLayout>
  );
}

const s = StyleSheet.create({
  detail: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
