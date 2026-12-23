import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { InfoCard } from '@/components/finance/finance-ui';
import { AppText } from '@/components/ui/app-text';
import { AppButton } from '@/components/ui/app-button';
import { ConsentCheckbox } from '@/features/ekyc/components/ekyc-ui';
import { TransactionAuthModal } from '@/features/auth/components/transaction-auth-modal';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { trustedBrowserUrl } from '@/services/api/trusted-browser-url';
import { startForegroundPolling } from '@/services/foreground-polling';
import {
  apiErrorMessage,
  financeApi,
  type ApiSmartCaSigningTransaction,
  type ApiSmartCaCredential,
  type Signing,
} from '../api/finance.api';
import { matchesSigning } from '../utils/contract-signing';
import { LoanSignaturePad, type LoanSignaturePadHandle } from './loan-signature-pad';

export function AgreementSignatureForm({ agreement, reload }: { agreement: Signing; reload: () => void }) {
  const { t } = useI18n();
  const theme = useTheme();
  const userId = useAuthStore((state) => state.currentUser?.id);
  const [consent, setConsent] = useState(false);
  const [smart, setSmart] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [signature, setSignature] = useState('');
  const [tx, setTx] = useState<ApiSmartCaSigningTransaction | null>(null);
  const [credentials, setCredentials] = useState<ApiSmartCaCredential[]>([]);
  const [link, setLink] = useState(false);
  const pad = useRef<LoanSignaturePadHandle>(null);
  const locked = useRef(false);
  const run = useCallback(async (action: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    setWorking(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      locked.current = false;
      setWorking(false);
    }
  }, []);
  const check = useCallback(
    async (result: ApiSmartCaSigningTransaction) => {
      if (!matchesSigning(agreement, result)) {
        setError(t('signing.changed'));
        reload();
        return;
      }
      setTx(result);
      if (result.status === 'SIGNED' && consent) {
        await financeApi.signAgreement(agreement, {
          signatureMethod: 'SMART_CA',
          transactionId: result.transactionId,
        });
        reload();
      }
    },
    [agreement, consent, reload, t],
  );
  const pending = tx?.status === 'CREATED' || tx?.status === 'PENDING_USER_CONFIRMATION';
  useFocusEffect(
    useCallback(() => {
      if (!tx || !pending || !smart || !consent) return;
      return startForegroundPolling(
        () => void run(async () => check(await financeApi.agreementSmartCa(agreement.loanId, tx.transactionId))),
        5000,
      );
    }, [tx, pending, smart, consent, run, check, agreement.loanId]),
  );
  const start = async (credentialId?: string) => {
    const current = await financeApi.currentAgreementSmartCa(agreement.loanId);
    if (current) return check(current);
    const connection = await financeApi.smartCaConnection();
    if (!credentialId && connection.connected && !connection.defaultCredentialId) {
      const choices = await financeApi.smartCaCredentials();
      if (choices.length > 1) {
        setCredentials(choices);
        return;
      }
      credentialId = choices[0]?.credentialId;
    }
    setLink(!connection.connected);
    const transaction = await financeApi.startAgreementSmartCa(
      agreement,
      credentialId ?? connection.defaultCredentialId ?? undefined,
    );
    setLink(false);
    setCredentials([]);
    await check(transaction);
  };
  const linkAccount = async () => {
    const redirect = Linking.createURL('smart-ca-callback');
    const auth = await financeApi.startSmartCaAuthorization(redirect);
    const result = await WebBrowser.openAuthSessionAsync(
      trustedBrowserUrl(auth.authorizationUrl, 'smart-ca'),
      redirect,
    );
    if (result.type === 'success') await start();
  };
  const sign = async () => {
    if (!consent) return;
    if (smart) {
      if (tx && (pending || tx.status === 'SIGNED'))
        return check(
          await financeApi.agreementSmartCa(
            agreement.loanId,
            tx.transactionId,
            !!pending && tx.provider === 'VNPT_SMART_CA_MOCK',
          ),
        );
      return start();
    }
    if (!pad.current?.hasSignature()) {
      setError(t('finance.loanApplicationReview.signatureRequired'));
      return;
    }
    setSignature(await pad.current.capture());
  };
  const decline = () =>
    Alert.alert(t('signing.decline'), t('signing.declineBody'), [
      { text: t('ui.common.cancel'), style: 'cancel' },
      {
        text: t('signing.decline'),
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            await financeApi.declineAgreement(agreement);
            reload();
          }),
      },
    ]);
  return (
    <InfoCard style={{ gap: 14 }}>
      <AppText variant="bodyStrong">{t('finance.loanApplicationReview.signatureMethod')}</AppText>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[false, true].map((method) => (
          <Pressable
            key={String(method)}
            accessibilityRole="radio"
            accessibilityState={{ selected: smart === method }}
            disabled={working}
            onPress={() => {
              setSmart(method);
              setError('');
            }}
            style={{
              flex: 1,
              padding: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: smart === method ? theme.primary : theme.border,
              alignItems: 'center',
            }}
          >
            <AppText color={smart === method ? 'primary' : 'mutedForeground'} variant="bodyStrong">
              {method ? 'VNPT SmartCA' : t('finance.loanApplicationReview.handwritten')}
            </AppText>
          </Pressable>
        ))}
      </View>
      {!smart ? (
        <>
          <LoanSignaturePad
            ref={pad}
            backgroundColor={theme.input}
            borderColor={theme.border}
            strokeColor={theme.foreground}
            placeholder={t('signing.signaturePlaceholder')}
            placeholderColor={theme.mutedForeground}
          />
          <Pressable onPress={() => pad.current?.clear()}>
            <AppText color="primary">{t('finance.loanApplicationReview.clearSignature')}</AppText>
          </Pressable>
        </>
      ) : (
        <>
          <AppText color="mutedForeground">{t('signing.smartCaConfirm')}</AppText>
          {link && (
            <AppButton disabled={working || !consent} onPress={() => void run(linkAccount)}>
              {t('signing.link')}
            </AppButton>
          )}
          {credentials.map((item) => (
            <Pressable
              key={item.credentialId}
              disabled={working || !consent}
              onPress={() => void run(() => start(item.credentialId))}
            >
              <AppText color="primary">
                {item.certificate.subject} · {item.certificate.serialNumber ?? item.credentialId}
              </AppText>
            </Pressable>
          ))}
        </>
      )}
      <ConsentCheckbox
        checked={consent}
        label={t('signing.consent')}
        onPress={() => !working && setConsent((value) => !value)}
      />
      {!!error && <AppText color="destructive">{error}</AppText>}
      <AppButton disabled={working || !consent} onPress={() => void run(sign)}>
        {working
          ? t('common.loading')
          : smart && pending
            ? tx.provider === 'VNPT_SMART_CA_MOCK'
              ? t('signing.smartCaMock')
              : t('finance.loanApplicationReview.smartCaPending')
            : smart && tx?.status === 'SIGNED'
              ? t('signing.smartCaComplete')
              : t('signing.sign')}
      </AppButton>
      <Pressable
        onPress={decline}
        accessibilityRole="button"
        disabled={working}
        style={{ alignItems: 'center', padding: 10 }}
      >
        <AppText variant="bodyStrong" color="destructive">
          {t('signing.decline')}
        </AppText>
      </Pressable>
      <TransactionAuthModal
        visible={!!signature}
        onClose={() => {
          if (!working) setSignature('');
        }}
        working={working}
        currentUserId={userId}
        errorMessage={error}
        title={t('signing.sign')}
        submitButtonText={t('signing.sign')}
        onSubmit={({ pin, otp }) =>
          run(async () => {
            if (!consent || !signature) return;
            await financeApi.signAgreement(agreement, {
              signatureMethod: 'HANDWRITTEN',
              signatureData: signature,
              transactionPin: pin,
              smartOtp: otp,
            });
            setSignature('');
            reload();
          })
        }
      />
    </InfoCard>
  );
}
