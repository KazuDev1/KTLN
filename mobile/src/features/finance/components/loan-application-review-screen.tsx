import * as WebBrowser from 'expo-web-browser';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CircleCheck, FileText, Landmark, LockKeyhole, UserRound } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { ErrorState, LoadingState } from '@/components/finance/finance-ui';
import { ConsentCheckbox } from '@/features/ekyc/components/ekyc-ui';
import { apiErrorMessage, financeApi, type ApiLoanApplicationContract, type ApiSmartCaSigningTransaction, type LoanApplicationSignatureMethod, useFinanceResource } from '@/features/finance/api/finance.api';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { LoanSignaturePad, type LoanSignaturePadHandle } from '@/features/finance/components/loan-signature-pad';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { typography } from '@/theme/tokens';

import { StyledCard, StyledRow } from './premium-ui';

function fillTemplate(template: string, value: string | number) {
  return template.replace('{{version}}', String(value)).replace('{{date}}', String(value));
}

export function LoanApplicationReviewScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { locale, t } = useI18n();
  const { loanId } = useLocalSearchParams<{ loanId?: string }>();
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [actionError, setActionError] = useState<string>();
  const [actionInProgress, setActionInProgress] = useState(false);
  const [signedContract, setSignedContract] = useState<ApiLoanApplicationContract>();
  const [signatureMethod, setSignatureMethod] = useState<LoanApplicationSignatureMethod>('HANDWRITTEN');
  const [signaturePadVisible, setSignaturePadVisible] = useState(false);
  const [smartCaVisible, setSmartCaVisible] = useState(false);
  const [smartCaTransaction, setSmartCaTransaction] = useState<ApiSmartCaSigningTransaction>();
  const signaturePadRef = useRef<LoanSignaturePadHandle>(null);
  const actionLockRef = useRef(false);

  const resource = useFinanceResource(
    useCallback(() => {
      if (!loanId) return Promise.reject(new Error('Missing loan ID'));
      return financeApi.loanApplicationReview(loanId);
    }, [loanId]),
  );
  const supportingDocumentsResource = useFinanceResource(
    useCallback(() => {
      if (!loanId) return Promise.resolve([]);
      return financeApi.supportingDocuments(loanId);
    }, [loanId]),
  );

  const review = resource.data;
  const contract = signedContract ?? review?.contract;
  const isSigned = contract?.status === 'ACTIVE';
  const formatDateTime = (value: string | null | undefined) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-US');
  };

  const viewContract = () => {
    if (!loanId || !contract?.documentUrl) {
      setActionError(t('finance.loanApplicationReview.documentUnavailable'));
      return;
    }
    setActionError(undefined);
    router.push({
      params: { loanId },
      pathname: '/(app)/loans/contract-viewer',
    });
  };

  const sign = async (input: {
    signatureMethod: LoanApplicationSignatureMethod;
    transactionId?: string;
    providerTransactionId?: string;
    signatureData?: string;
  }) => {
    if (!loanId || !contract || !consentAccepted || actionLockRef.current) return;
    actionLockRef.current = true;
    setActionInProgress(true);
    setActionError(undefined);
    try {
      const signed = await financeApi.signLoanApplicationContract(loanId, contract.id, {
        consentAccepted: true,
        ...input,
      });
      setSignedContract(signed);
      setSignaturePadVisible(false);
      setSmartCaVisible(false);
      setSmartCaTransaction(undefined);
      Alert.alert(t('finance.loanApplicationReview.signedSuccess'));
    } catch (reason) {
      setActionError(apiErrorMessage(reason));
    } finally {
      actionLockRef.current = false;
      setActionInProgress(false);
    }
  };

  const openSignaturePad = () => {
    if (!consentAccepted) return;
    signaturePadRef.current?.clear();
    setSignaturePadVisible(true);
  };

  const openSmartCa = async () => {
    if (!loanId || !contract || !consentAccepted || actionLockRef.current) return;
    actionLockRef.current = true;
    setActionInProgress(true);
    setActionError(undefined);
    try {
      const transaction = await financeApi.createSmartCaSigningTransaction(loanId, contract.id);
      setSmartCaTransaction(transaction);
      setSmartCaVisible(true);
    } catch (reason) {
      setActionError(apiErrorMessage(reason));
    } finally {
      actionLockRef.current = false;
      setActionInProgress(false);
    }
  };

  const beginSelectedSignature = () => {
    if (!review || !contract || !consentAccepted) return;
    Alert.alert(
      t('finance.loanApplicationReview.confirmSignTitle'),
      t('finance.loanApplicationReview.confirmSignMessage'),
      [
        { style: 'cancel', text: t('finance.loanApplicationReview.cancel') },
        {
          onPress: () => {
            if (signatureMethod === 'HANDWRITTEN') openSignaturePad();
            else void openSmartCa();
          },
          text: t('finance.loanApplicationReview.confirm'),
        },
      ],
    );
  };

  const confirmHandwrittenSignature = async () => {
    if (!signaturePadRef.current?.hasSignature()) {
      setActionError(t('finance.loanApplicationReview.signatureRequired' as any));
      return;
    }
    try {
      const signatureData = await signaturePadRef.current.capture();
      await sign({ signatureData, signatureMethod: 'HANDWRITTEN' });
    } catch (reason) {
      setActionError(reason instanceof Error && reason.message === 'SIGNATURE_CAPTURE_FAILED'
        ? t('finance.loanApplicationReview.signatureCaptureFailed' as any)
        : apiErrorMessage(reason));
    }
  };

  const confirmSmartCaSignature = async () => {
    if (!loanId || !smartCaTransaction || actionLockRef.current) return;
    actionLockRef.current = true;
    setActionError(undefined);
    setActionInProgress(true);
    try {
      const confirmed = await financeApi.confirmSmartCaSigningTransaction(loanId, smartCaTransaction.transactionId);
      setSmartCaTransaction(confirmed);
      const refreshed = await financeApi.loanApplicationReview(loanId);
      setSignedContract(refreshed.contract);
      setSmartCaVisible(false);
      Alert.alert(t('finance.loanApplicationReview.smartCaConfirmSuccess' as any));
    } catch (reason) {
      setActionError(apiErrorMessage(reason));
    } finally {
      actionLockRef.current = false;
      setActionInProgress(false);
    }
  };

  const submit = async () => {
    if (!review || !contract || !isSigned || actionLockRef.current) return;
    actionLockRef.current = true;
    setActionInProgress(true);
    setActionError(undefined);
    try {
      await financeApi.submitLoanDraft(review.loan.id, contract.previewFingerprint);
      Alert.alert(
        t('finance.loanApplicationReview.submittedTitle'),
        t('finance.loanApplicationReview.submittedMessage'),
        [{ onPress: () => router.replace('/(app)/(tabs)/loans'), text: t('finance.loanApplicationReview.done') }],
      );
    } catch (reason) {
      setActionError(apiErrorMessage(reason));
    } finally {
      actionLockRef.current = false;
      setActionInProgress(false);
    }
  };

  const confirmSubmit = () => {
    Alert.alert(
      t('finance.loanApplicationReview.confirmSubmitTitle'),
      t('finance.loanApplicationReview.confirmSubmitMessage'),
      [
        { style: 'cancel', text: t('finance.loanApplicationReview.cancel') },
        { onPress: () => void submit(), text: t('finance.loanApplicationReview.submit') },
      ],
    );
  };

  if (resource.loading) {
    return (
      <View style={{ backgroundColor: theme.background, flex: 1 }}>
        <StatusBar style="light" />
        <GradientHeader title={t('finance.loanApplicationReview.title')} subtitle={t('finance.loanApplicationReview.subtitle')} onBack={() => router.back()} />
        <LoadingState />
      </View>
    );
  }
  if (resource.error || !review || !contract) {
    return (
      <View style={{ backgroundColor: theme.background, flex: 1 }}>
        <StatusBar style="light" />
        <GradientHeader title={t('finance.loanApplicationReview.title')} subtitle={t('finance.loanApplicationReview.subtitle')} onBack={() => router.back()} />
        <ErrorState message={resource.error ? apiErrorMessage(resource.error) : t('finance.loanApplicationReview.documentUnavailable')} onRetry={resource.reload} />
      </View>
    );
  }

  return (
    <View style={{ backgroundColor: theme.background, flex: 1 }}>
      <StatusBar style="light" />
      <GradientHeader title={t('finance.loanApplicationReview.title')} subtitle={t('finance.loanApplicationReview.subtitle')} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ alignItems: 'center', paddingBottom: 28, paddingHorizontal: 12, paddingTop: 10 }} showsVerticalScrollIndicator={false}>
        <View style={{ gap: 8, maxWidth: 440, width: '100%' }}>
          <StyledCard
            icon={<UserRound color={theme.primary} size={22} />}
            title={t('finance.loanApplicationReview.borrowerInformation')}
          >
            <StyledRow label={t('finance.loanApplicationReview.fullName')} value={review.borrower.fullName || '—'} />
            <StyledRow label={t('finance.loanApplicationReview.citizenId')} value={review.borrower.citizenIdMasked || '—'} />
            <StyledRow isLast label={t('finance.loanApplicationReview.phoneNumber')} value={review.borrower.phoneNumber || '—'} />
          </StyledCard>

          <StyledCard
            icon={<Landmark color={theme.primary} size={22} />}
            title={t('finance.loanApplicationReview.loanInformation')}
          >
            <StyledRow label={t('finance.loanApplicationReview.amount')} value={formatVnd(review.loan.amount)} />
            <StyledRow label={t('finance.loanApplicationReview.purpose')} value={review.loan.purpose || '—'} />
            <StyledRow label={t('finance.loanApplicationReview.term')} value={`${review.loan.termMonths} ${t('finance.loanPreview.months')}`} />
            <StyledRow label={t('finance.loanApplicationReview.interestRate')} value={`${review.loan.annualInterestRate}%`} isLast />
          </StyledCard>

          <StyledCard
            icon={<FileText color={theme.primary} size={22} />}
            title={t('finance.loanApplicationReview.supportingDocumentsTitle' as any)}
            subtitle={t('finance.loanApplicationReview.supportingDocumentsSubtitle' as any)}
          >
            <View style={{ gap: 8, paddingVertical: 12 }}>
              {supportingDocumentsResource.data?.length ? supportingDocumentsResource.data.map((document) => (
                <View key={document.id} style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                  <FileText color={theme.primary} size={17} />
                  <AppText color="mutedForeground" style={{ flex: 1, fontSize: typography.fontSize.xs }} numberOfLines={1}>
                    {document.originalFileName}
                  </AppText>
                  <AppButton
                    containerStyle={{ alignSelf: 'flex-start', width: 'auto' }}
                    disabled={!document.viewUrl}
                    onPress={() => document.viewUrl ? void WebBrowser.openBrowserAsync(document.viewUrl, { toolbarColor: theme.primary }) : undefined}
                    style={{ backgroundColor: theme.input, borderColor: theme.primary, borderWidth: 1, minHeight: 32, paddingHorizontal: 10 }}
                    textStyle={{ color: theme.primary, fontSize: typography.fontSize.xs }}
                  >
                    {t('finance.loanApplicationReview.viewDocument' as any)}
                  </AppButton>
                </View>
              )) : (
                <AppText color="mutedForeground" variant="caption">
                  {t('finance.loanApplicationReview.noSupportingDocuments' as any)}
                </AppText>
              )}
            </View>
          </StyledCard>

          <StyledCard
            icon={<FileText color={theme.primary} size={22} />}
            title={t('finance.loanApplicationReview.loanContract')}
            subtitle={fillTemplate(t('finance.loanApplicationReview.contractVersion'), contract.version)}
          >
            <View style={{ gap: 12, paddingVertical: 12 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                {isSigned ? <CircleCheck color={theme.success} size={18} /> : <LockKeyhole color={theme.warning} size={18} />}
                <AppText color={isSigned ? 'success' : 'mutedForeground'} variant="bodyStrong">
                  {isSigned ? t('finance.loanApplicationReview.contractSigned') : t('finance.loanApplicationReview.contractPending')}
                </AppText>
              </View>
              {isSigned ? (
                <AppText color="mutedForeground" variant="caption">
                  {fillTemplate(t('finance.loanApplicationReview.signedAt'), formatDateTime(contract.signedAt))}
                </AppText>
              ) : null}
              {isSigned && contract.signatureMethod ? (
                <AppText color="mutedForeground" variant="caption">
                  {t('finance.loanApplicationReview.signedMethod' as any)}: {contract.signatureMethod === 'HANDWRITTEN'
                    ? t('finance.loanApplicationReview.handwritten' as any)
                    : t('finance.loanApplicationReview.smartCa' as any)}
                </AppText>
              ) : null}
              <AppButton onPress={viewContract} style={{ backgroundColor: theme.input, borderColor: theme.primary, borderWidth: 1, elevation: 0 }} textStyle={{ color: theme.primary }}>
                {t('finance.loanApplicationReview.viewContract')}
              </AppButton>
              {!isSigned ? (
                <>
                  <AppText variant="bodyStrong">{t('finance.loanApplicationReview.signatureMethod' as any)}</AppText>
                  <View style={{ gap: 8 }}>
                    {(['HANDWRITTEN', 'SMART_CA'] as LoanApplicationSignatureMethod[]).map((method) => {
                      const selected = signatureMethod === method;
                      return (
                        <Pressable
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          key={method}
                          onPress={() => setSignatureMethod(method)}
                          style={[styles.methodOption, { backgroundColor: selected ? `${theme.primary}12` : theme.input, borderColor: selected ? theme.primary : theme.border }]}
                        >
                          <View style={[styles.methodRadio, { borderColor: selected ? theme.primary : theme.border }]}>
                            {selected ? <View style={[styles.methodRadioDot, { backgroundColor: theme.primary }]} /> : null}
                          </View>
                          <View style={{ flex: 1, gap: 2 }}>
                            <AppText variant="bodyStrong">{method === 'HANDWRITTEN' ? t('finance.loanApplicationReview.handwritten' as any) : t('finance.loanApplicationReview.smartCa' as any)}</AppText>
                            <AppText color="mutedForeground" variant="caption">{method === 'HANDWRITTEN' ? t('finance.loanApplicationReview.handwrittenDescription' as any) : t('finance.loanApplicationReview.smartCaDescription' as any)}</AppText>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                  <ConsentCheckbox checked={consentAccepted} label={t('finance.loanApplicationReview.consent')} onPress={() => setConsentAccepted((value) => !value)} />
                  <AppButton disabled={!consentAccepted || actionInProgress} loading={actionInProgress} onPress={beginSelectedSignature}>
                    {t('finance.loanApplicationReview.signApplication')}
                  </AppButton>
                </>
              ) : null}
            </View>
          </StyledCard>

          {actionError ? (
            <View style={{ backgroundColor: `${theme.destructive}15`, borderRadius: 10, padding: 12 }}>
              <AppText color="destructive" style={{ fontSize: typography.fontSize.sm }} variant="caption">{actionError}</AppText>
            </View>
          ) : null}

          <AppButton disabled={!isSigned || actionInProgress} loading={actionInProgress} onPress={confirmSubmit} style={{ marginTop: 4 }}>
            {t('finance.loanApplicationReview.submitApplication')}
          </AppButton>
        </View>
      </ScrollView>
      <Modal animationType="slide" onRequestClose={() => setSignaturePadVisible(false)} transparent visible={signaturePadVisible}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <AppText variant="title">{t('finance.loanApplicationReview.handwrittenTitle' as any)}</AppText>
            <AppText color="mutedForeground" variant="caption">{t('finance.loanApplicationReview.handwrittenDescription' as any)}</AppText>
            <LoanSignaturePad
              backgroundColor={theme.input}
              borderColor={theme.border}
              ref={signaturePadRef}
              strokeColor={theme.foreground}
            />
            {actionError ? <AppText color="destructive" variant="caption">{actionError}</AppText> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AppButton containerStyle={{ flex: 1 }} onPress={() => signaturePadRef.current?.clear()} style={{ backgroundColor: theme.input, borderColor: theme.border, borderWidth: 1 }} textStyle={{ color: theme.foreground }}>
                {t('finance.loanApplicationReview.clearSignature' as any)}
              </AppButton>
              <AppButton containerStyle={{ flex: 1 }} disabled={actionInProgress} loading={actionInProgress} onPress={() => void confirmHandwrittenSignature()}>
                {t('finance.loanApplicationReview.confirm' as any)}
              </AppButton>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <Modal animationType="slide" onRequestClose={() => setSmartCaVisible(false)} transparent visible={smartCaVisible}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <AppText variant="title">{t('finance.loanApplicationReview.smartCaTitle' as any)}</AppText>
            <AppText color="mutedForeground" variant="caption">{t('finance.loanApplicationReview.smartCaDescription' as any)}</AppText>
            <View style={{ backgroundColor: theme.input, borderColor: theme.border, borderRadius: 12, borderWidth: 1, gap: 6, padding: 12 }}>
              <AppText variant="bodyStrong">{t('finance.loanApplicationReview.smartCaPending' as any)}</AppText>
              <AppText color="mutedForeground" variant="caption">{t('finance.loanApplicationReview.smartCaTransaction' as any)}: {smartCaTransaction?.providerTransactionId?.slice(0, 24)}…</AppText>
              <AppText color="mutedForeground" variant="caption">{t('finance.loanApplicationReview.smartCaEnvironment' as any)}</AppText>
            </View>
            {actionError ? <AppText color="destructive" variant="caption">{actionError}</AppText> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AppButton containerStyle={{ flex: 1 }} onPress={() => setSmartCaVisible(false)} style={{ backgroundColor: theme.input, borderColor: theme.border, borderWidth: 1 }} textStyle={{ color: theme.foreground }}>
                {t('finance.loanApplicationReview.cancel')}
              </AppButton>
              <AppButton containerStyle={{ flex: 1 }} disabled={actionInProgress} loading={actionInProgress} onPress={() => void confirmSmartCaSignature()}>
                {t('finance.loanApplicationReview.confirm' as any)}
              </AppButton>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  methodOption: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
  },
  methodRadio: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  methodRadioDot: { borderRadius: 5, height: 10, width: 10 },
  modalBackdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(2,6,23,0.72)',
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    gap: 12,
    maxWidth: 440,
    padding: 16,
    width: '100%',
  },
});
