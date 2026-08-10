import { CircleDollarSign } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { AppScreen, EmptyState, ErrorState, InfoCard, ListRow, LoadingState, ProgressBar } from '@/components/finance/finance-ui';
import {
  ApiLoan,
  ApiLoanProduct,
  ApiRepaymentPreview,
  apiErrorMessage,
  financeApi,
  financeConstraints,
  isApiUuid,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { fundingPercent, formatVnd } from '@/features/finance/utils/formatters';

function LoanSummary({ loan, onInvest }: { loan: ApiLoan; onInvest?: () => void }) {
  const amount = Number(loan.amount);
  const funded = Number(loan.fundedAmount);
  return <InfoCard><ListRow icon={CircleDollarSign} subtitle={`Ká»³ háº¡n ${loan.termMonths} thÃ¡ng Â· ${loan.status}`} title={loan.purpose} value={formatVnd(amount)} /><ProgressBar value={fundingPercent(funded, amount)} /><AppText color="mutedForeground" variant="caption">ÄÃ£ huy Ä‘á»™ng {formatVnd(funded)}</AppText>{onInvest ? <AppButton onPress={onInvest}>Äáº§u tÆ° vÃ o khoáº£n vay</AppButton> : null}</InfoCard>;
}

export function LoanDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const loan = resource.data?.find((item) => item.id === id);
  return <AppScreen backHref="/marketplace" title="Chi tiáº¿t khoáº£n vay">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : loan ? <LoanSummary loan={loan} onInvest={() => router.push(`/investments/invest?loanId=${loan.id}`)} /> : <EmptyState message="Khoáº£n vay khÃ´ng tá»“n táº¡i hoáº·c khÃ´ng cÃ²n má»Ÿ Ä‘á»ƒ Ä‘áº§u tÆ°." title="KhÃ´ng tÃ¬m tháº¥y khoáº£n vay" />}</AppScreen>;
}

export function MyLoansScreen() {
  const router = useRouter();
  const resource = useFinanceResource(useCallback(() => financeApi.borrowerLoans(), []));
  return <AppScreen backHref="/home" title="Khoáº£n vay cá»§a tÃ´i">{resource.loading ? <LoadingState /> : resource.error ? <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /> : resource.data?.length ? resource.data.map((loan) => <LoanSummary key={loan.id} loan={loan} />) : <EmptyState actionLabel="ÄÄƒng kÃ½ vay" message="Báº¡n chÆ°a cÃ³ khoáº£n vay nÃ o." onAction={() => router.push('/loans/apply')} title="ChÆ°a cÃ³ khoáº£n vay" />}</AppScreen>;
}

export function LoanApplyScreen() {
  const router = useRouter();
  const resource = useFinanceResource(useCallback(() => financeApi.loanProducts(), []));
  
  const [selectedProductId, setSelectedProductId] = useState<number>();
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [termMonths, setTermMonths] = useState('');
  const [expectedDisbursementDate, setExpectedDisbursementDate] = useState(() => new Date(Date.now() + 86400000).toISOString().split('T')[0]);
  const [receivingAccountId, setReceivingAccountId] = useState('');
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  const selectedProduct = resource.data?.find((p) => p.id === selectedProductId);

  async function submit() {
    if (!selectedProduct) return;
    const numericAmount = Number(amount.replace(/[^0-9.]/g, ''));
    const numericTerm = Number(termMonths);
    if (!Number.isFinite(numericAmount) || !Number.isInteger(numericTerm) || purpose.trim().length < 5) {
      setError('Vui lA?ng nh?p s? ti?n, th?i h?n h?p l? vA  m?c `A-ch t?i thi?u 5 kA? t?.');
      return;
    }
    setSubmitting(true); setError(undefined);
    try { 
      const draft = await financeApi.createLoanDraft({
        loanProductId: selectedProduct.id,
        amount: numericAmount,
        termMonths: numericTerm,
        purpose: purpose.trim(),
        expectedDisbursementDate: expectedDisbursementDate ? new Date(expectedDisbursementDate).toISOString() : new Date(Date.now() + 86400000).toISOString(),
        receivingAccountId: receivingAccountId || undefined,
      }); 
      router.push(`/loans/preview?draftId=${draft.id}`); 
    }
    catch (reason) { setError(apiErrorMessage(reason)); }
    finally { setSubmitting(false); }
  }

  if (resource.loading) return <AppScreen title="?A?ng kA? vay v?n"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen title="?A?ng kA? vay v?n"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;
  if (!resource.data || resource.data.length === 0) return <AppScreen title="?A?ng kA? vay v?n"><EmptyState message="Hi?n khA?ng cA? s?n ph?m vay nA o phA? h?p v?i b?n." title="KhA?ng cA? gA?i vay" /></AppScreen>;

  if (!selectedProduct) {
    return (
      <AppScreen backHref="/home" title="Ch?n gA?i vay">
        {resource.data.map((p) => (
          <InfoCard key={p.id}>
            <ListRow icon={CircleDollarSign} title={p.name} subtitle={p.description || p.shortName} value="" />
            <AppButton onPress={() => {
              setSelectedProductId(p.id);
              setAmount(String(p.principal.default || ''));
              setTermMonths(String(p.term.default || ''));
            }}>Ch?n vay gA?i nA y</AppButton>
          </InfoCard>
        ))}
      </AppScreen>
    );
  }

  return (
    <AppScreen backHref="/home" title="?A?ng kA? vay v?n" subtitle={"S?n ph?m: " + selectedProduct.name}>
      <InfoCard>
        <AppInput keyboardType="numeric" label="S? ti?n c?n vay" onChangeText={setAmount} placeholder="Nh?p s? ti?n" value={amount} />
        <AppInput label="M?c `A-ch vay" onChangeText={setPurpose} placeholder="Nh?p m?c `A-ch vay" value={purpose} />
        <AppInput keyboardType="numeric" label="K? h?n (thA?ng)" onChangeText={setTermMonths} value={termMonths} />
        <AppInput label="NgA y gi? ki?n gi?i ngA?n (YYYY-MM-DD)" onChangeText={setExpectedDisbursementDate} value={expectedDisbursementDate} />
        <AppInput label="TA i kho?n nh?n ti?n (TA?y ch?n)" onChangeText={setReceivingAccountId} placeholder="Nh?p Account ID ho?c `? tr?ng" value={receivingAccountId} />
        {error ? <AppText color="destructive" variant="caption">{error}</AppText> : null}
        <AppButton disabled={submitting} loading={submitting} onPress={() => void submit()}>T?o yA?u c?u vay (Draft)</AppButton>
        <AppButton onPress={() => setSelectedProductId(undefined)}>Ch?n gA?i khA?c</AppButton>
      </InfoCard>
    </AppScreen>
  );
}

export function LoanApplicationReviewScreen() { return <AppScreen title="Xem láº¡i há»“ sÆ¡"><EmptyState actionLabel="Quay láº¡i há»“ sÆ¡" message="Há»“ sÆ¡ chá»‰ Ä‘Æ°á»£c táº¡o sau khi báº¡n gá»­i Ä‘áº§y Ä‘á»§ thÃ´ng tin trÃªn biá»ƒu máº«u vay." onAction={() => undefined} title="ChÆ°a cÃ³ há»“ sÆ¡ nhÃ¡p" /></AppScreen>; }
export function LoanApplicationSuccessScreen() { return <AppScreen title="Há»“ sÆ¡ vay"><EmptyState message="Tráº¡ng thÃ¡i há»“ sÆ¡ sáº½ hiá»ƒn thá»‹ trong danh sÃ¡ch khoáº£n vay sau khi API xá»­ lÃ½." title="Kiá»ƒm tra khoáº£n vay cá»§a báº¡n" /></AppScreen>; }
export function RepaymentScheduleScreen() { return <AppScreen title="Lá»‹ch tráº£ ná»£"><EmptyState message="Chá»n má»™t khoáº£n vay Ä‘Ã£ Ä‘Æ°á»£c cáº¥p Ä‘á»ƒ xem lá»‹ch tráº£ ná»£ tá»« API." title="ChÆ°a cÃ³ lá»‹ch tráº£ ná»£" /></AppScreen>; }

export function MakePaymentScreen() {
  const [loanId, setLoanId] = useState('');
  const [amount, setAmount] = useState('');
  const [smartOtp, setSmartOtp] = useState('');
  const [message, setMessage] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  async function submit() {
    if (!/^\d{6}$/.test(smartOtp)) { setMessage('Nháº­p Smart OTP gá»“m 6 chá»¯ sá»‘.'); return; }
    const numericAmount = Number(amount.replace(/[^0-9.]/g, ''));
    if (!isApiUuid(loanId) || !Number.isFinite(numericAmount) || numericAmount < financeConstraints.repaymentMinimum) { setMessage('Vui lÃ²ng nháº­p mÃ£ khoáº£n vay há»£p lá»‡ vÃ  sá»‘ tiá»n thanh toÃ¡n tá»« 1 VNÄ.'); return; }
    setSubmitting(true); setMessage(undefined);
    try { await financeApi.requestRepayment(loanId, numericAmount, smartOtp); setMessage('YÃªu cáº§u thanh toÃ¡n Ä‘Ã£ Ä‘Æ°á»£c gá»­i.'); }
    catch (reason) { setMessage(apiErrorMessage(reason)); }
    finally { setSubmitting(false); }
  }
  return <AppScreen title="Thanh toÃ¡n khoáº£n vay"><InfoCard><AppInput label="MÃ£ khoáº£n vay" onChangeText={setLoanId} value={loanId} /><AppInput keyboardType="numeric" label="Sá»‘ tiá»n thanh toÃ¡n" onChangeText={setAmount} value={amount} /><AppInput keyboardType="number-pad" label="Smart OTP" maxLength={6} onChangeText={setSmartOtp} placeholder="Nháº­p 6 chá»¯ sá»‘" value={smartOtp} />{message ? <AppText color="mutedForeground" variant="caption">{message}</AppText> : null}<AppButton disabled={submitting} loading={submitting} onPress={() => void submit()}>Gá»­i yÃªu cáº§u thanh toÃ¡n</AppButton></InfoCard></AppScreen>;
}

export function LoanPreviewScreen() {
  const router = useRouter();
  const { draftId } = useLocalSearchParams<{ draftId: string }>();
  
  const resource = useFinanceResource(useCallback(() => {
    if (!draftId) return Promise.reject(new Error('Missing draft ID'));
    return financeApi.previewRepayment(draftId);
  }, [draftId]));

  if (resource.loading) return <AppScreen title="Dá»± toÃ¡n khoáº£n vay"><LoadingState /></AppScreen>;
  if (resource.error) return <AppScreen title="Dá»± toÃ¡n khoáº£n vay"><ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} /></AppScreen>;
  if (!resource.data) return <AppScreen title="Dá»± toÃ¡n khoáº£n vay"><EmptyState message="KhÃ´ng thá»ƒ táº£i dá»± toÃ¡n." title="Lá»—i" /></AppScreen>;

  const preview = resource.data;

  return (
    <AppScreen backHref="/loans/apply" title="Dá»± toÃ¡n khoáº£n vay" subtitle="ÄÃ¢y chá»‰ lÃ  lá»‹ch tráº£ ná»£ Æ°á»›c tÃ­nh">
      <InfoCard>
        <ListRow icon={CircleDollarSign} title="Sá»‘ tiá»n vay" value={formatVnd(preview.principal)} />
        <ListRow icon={CircleDollarSign} title="Tá»•ng lÃ£i dá»± kiáº¿n" value={formatVnd(preview.totalInterest)} />
        <ListRow icon={CircleDollarSign} title="Tá»•ng pháº£i tráº£" value={formatVnd(preview.totalRepayment)} />
        <AppText color="mutedForeground" variant="caption" style={{ marginTop: 8 }}>
          LÆ°u Ã½: Báº£ng tÃ­nh nÃ y dá»±a trÃªn cáº¥u hÃ¬nh sáº£n pháº©m hiá»‡n táº¡i vÃ  mang tÃ­nh cháº¥t Æ°á»›c tÃ­nh. Lá»‹ch tráº£ ná»£ chÃ­nh thá»©c sáº½ Ä‘Æ°á»£c táº¡o sau khi giáº£i ngÃ¢n.
        </AppText>
      </InfoCard>

      <AppText variant="title" style={{ marginTop: 16, marginBottom: 8, paddingHorizontal: 16 }}>
        Chi tiáº¿t cÃ¡c ká»³ (Tá»•ng: {preview.numberOfRepayments} ká»³)
      </AppText>

      {preview.installments.map((inst, idx) => (
        <InfoCard key={idx}>
          <ListRow 
            icon={CircleDollarSign} 
            title={`Ká»³ ${inst.installmentNumber} - ${new Date(inst.dueDate).toLocaleDateString('vi-VN')}`} 
            subtitle={`Gá»‘c: ${formatVnd(inst.principal)} | LÃ£i: ${formatVnd(inst.interest)}`}
            value={formatVnd(inst.total)} 
          />
        </InfoCard>
      ))}

      <View style={{ padding: 16 }}>
        <AppButton onPress={() => router.push('/loans')} style={{ marginBottom: 8 }}>Vá» danh sÃ¡ch khoáº£n vay</AppButton>
        <AppButton onPress={() => router.back()}>Quay láº¡i chá»‰nh sá»­a</AppButton>
      </View>
    </AppScreen>
  );
}


