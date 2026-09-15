import { useRouter } from 'expo-router';
import { CheckCircle2, IdCard, ScanFace, ShieldCheck, Upload } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AppScreen, InfoCard, ListRow, StatusBadge } from '@/components/finance/finance-ui';
import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useI18n } from '@/i18n/i18n-provider';

export function IdentityIntroScreen() {
  const router = useRouter();
  const { t } = useI18n();

  return (
    <AppScreen backHref="/home" title={t('ui.auth.identityVerification')} subtitle={t('ui.auth.identityIntroSubtitle')}>
      <InfoCard>
        <ShieldCheck size={34} />
        <AppText variant="title">{t('ui.auth.whyVerify')}</AppText>
        <AppText color="mutedForeground" variant="body">
          {t('ui.auth.identityDescription')}
        </AppText>
      </InfoCard>
      <InfoCard>
        <ListRow icon={IdCard} subtitle={t('ui.auth.validCitizenId')} title={t('ui.auth.acceptedDocuments')} />
        <ListRow icon={ScanFace} subtitle={t('ui.auth.clearFacePhoto')} title={t('ui.auth.faceVerification')} />
        <ListRow icon={ShieldCheck} subtitle={t('ui.auth.encryptedData')} title={t('ui.auth.dataProtection')} />
      </InfoCard>
      <AppButton onPress={() => router.push('/identity-verification')}>{t('ui.auth.startVerification')}</AppButton>
    </AppScreen>
  );
}

export function IdentityVerificationScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const { t } = useI18n();
  const valid = name.trim().length > 1 && idNumber.length >= 9;

  return (
    <AppScreen backHref="/identity-intro" title={t('ui.auth.identityInfo')} subtitle={t('ui.auth.identityStep')}>
      <InfoCard>
        <AppInput label={t('ui.auth.fullName')} onChangeText={setName} value={name} />
        <AppInput inputMode="numeric" keyboardType="numeric" label={t('ui.auth.citizenId')} onChangeText={setIdNumber} placeholder={t('ui.auth.citizenIdPlaceholder')} value={idNumber} />
        <AppInput label={t('ui.auth.dateOfBirth')} placeholder="DD/MM/YYYY" />
        <AppInput label={t('ui.auth.permanentAddress')} placeholder={t('ui.auth.addressPlaceholder')} />
      </InfoCard>
      <InfoCard>
        <ListRow icon={Upload} subtitle={t('ui.auth.documentHint')} title={t('ui.auth.documentFront')} value={t('ui.auth.uploadDocument')} />
        <ListRow icon={Upload} subtitle={t('ui.auth.documentHint')} title={t('ui.auth.documentBack')} value={t('ui.auth.uploadDocument')} />
        <ListRow icon={ScanFace} subtitle={t('ui.auth.faceFrameHint')} title={t('ui.auth.portrait')} value={t('ui.auth.capturePhoto')} />
      </InfoCard>
      <AppButton disabled={!valid} onPress={() => router.push('/identity-result')}>
        {t('ui.auth.submitVerification')}
      </AppButton>
    </AppScreen>
  );
}

export function IdentityResultScreen() {
  const router = useRouter();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { t } = useI18n();

  return (
    <AppScreen title={t('ui.auth.verificationResult')}>
      <InfoCard style={styles.result}>
        <CheckCircle2 size={46} />
        <AppText variant="title">{t('ui.auth.verificationWaiting')}</AppText>
        <AppText color="mutedForeground" style={styles.center} variant="body">
          {t('ui.auth.verificationWaitingMessage')}
        </AppText>
        <StatusBadge label={t('ui.auth.unverified')} tone="warning" />
      </InfoCard>
      <AppButton onPress={() => router.replace(isAuthenticated ? '/home' : '/login')}>
        {isAuthenticated ? t('ui.auth.goHome') : t('ui.auth.loginToContinue')}
      </AppButton>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  result: { alignItems: 'center' },
});
