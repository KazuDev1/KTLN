import { CircleDollarSign, FileText } from 'lucide-react-native';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  View,
} from 'react-native';

import {
  AppScreen,
  EmptyState,
  ErrorState,
  InfoCard,
  ListRow,
  LoadingState,
} from '@/components/finance/finance-ui';
import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import {
  apiErrorMessage,
  FinanceApiError,
  financeApi,
  type ApiContract,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import {
  LoanSignaturePad,
  type LoanSignaturePadHandle,
} from '@/features/finance/components/loan-signature-pad';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';

export function ContractScreen() {
  const theme = useTheme();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const [signedContract, setSignedContract] = useState<ApiContract>();
  const [signatureVisible, setSignatureVisible] = useState(false);
  const [signing, setSigning] = useState(false);
  const [creatingContract, setCreatingContract] = useState(false);
  const signaturePadRef = useRef<LoanSignaturePadHandle>(null);

  const resource = useFinanceResource(useCallback(() => {
    if (!loanId) return Promise.reject(new Error('Missing loan ID'));
    return financeApi.getContract(loanId);
  }, [loanId]));

  const contract = signedContract ?? resource.data;

  const sign = async () => {
    if (!loanId || !contract || signing || !signaturePadRef.current?.hasSignature()) {
      return;
    }
    setSigning(true);
    try {
      const signatureData = await signaturePadRef.current.capture();
      const signed = await financeApi.signContract(loanId, {
        consentAccepted: true,
        signatureData,
        signatureMethod: 'HANDWRITTEN',
      });
      setSignedContract(signed);
      setSignatureVisible(false);
      Alert.alert(
        'Đã ký hợp đồng',
        'Hệ thống sẽ tự động tiếp tục giải ngân khi các điều kiện đã hoàn tất.',
      );
    } catch (reason) {
      Alert.alert('Không thể ký hợp đồng', apiErrorMessage(reason));
    } finally {
      setSigning(false);
    }
  };

  const createFundedContract = async () => {
    if (!loanId || creatingContract) return;
    setCreatingContract(true);
    try {
      setSignedContract(await financeApi.createContract(loanId));
    } catch (reason) {
      Alert.alert('Không thể tạo hợp đồng', apiErrorMessage(reason));
    } finally {
      setCreatingContract(false);
    }
  };

  if (resource.loading && !contract) {
    return <AppScreen title="Hợp đồng vay"><LoadingState /></AppScreen>;
  }
  if (resource.error && !contract) {
    const contractNotCreated =
      resource.error instanceof FinanceApiError &&
      resource.error.code === 'CONTRACT_NOT_FOUND';
    return (
      <AppScreen title="Hợp đồng vay">
        {contractNotCreated ? (
          <InfoCard>
            <AppText variant="title">Chưa có hợp đồng funded</AppText>
            <AppText color="mutedForeground" variant="caption">
              Khoản vay đã đủ vốn nhưng hợp đồng chưa được tạo. Bạn có thể tạo hợp đồng để tiếp tục ký.
            </AppText>
            <AppButton disabled={creatingContract} loading={creatingContract} onPress={() => void createFundedContract()} style={{ marginTop: 12 }}>
              Tạo hợp đồng
            </AppButton>
          </InfoCard>
        ) : (
          <ErrorState message={apiErrorMessage(resource.error)} onRetry={resource.reload} />
        )}
      </AppScreen>
    );
  }
  if (!contract) {
    return (
      <AppScreen title="Hợp đồng vay">
        <EmptyState message="Chưa có hợp đồng được tạo cho khoản vay này." title="Không tìm thấy" />
      </AppScreen>
    );
  }

  const isSigned = contract.status === 'ACTIVE';
  return (
    <AppScreen
      backHref={`/loans/${loanId}`}
      subtitle={`Mã hợp đồng: ${contract.contractNumber || contract.id}`}
      title="Hợp đồng vay"
    >
      <InfoCard>
        <ListRow icon={FileText} title="Trạng thái hợp đồng" value={isSigned ? 'Đã ký (ACTIVE)' : 'Chờ ký'} />
        <ListRow icon={CircleDollarSign} title="Số tiền vay" value={formatVnd(Number(contract.amount))} />
        <ListRow icon={CircleDollarSign} title="Kỳ hạn" value={`${contract.termMonths} tháng`} />
        {contract.signedAt ? <ListRow icon={FileText} title="Ngày ký" value={new Date(contract.signedAt).toLocaleDateString('vi-VN')} /> : null}
      </InfoCard>
      {isSigned ? (
        <AppText color="mutedForeground" style={{ padding: 16, textAlign: 'center' }}>
          Hợp đồng đã được ký thành công. Không cần ký lại.
        </AppText>
      ) : (
        <InfoCard>
          <AppText variant="title">Ký hợp đồng vay</AppText>
          <AppText color="mutedForeground" variant="caption">
            Chữ ký của borrower là chữ ký bắt buộc cho funded contract. Sau khi ký, hệ thống sẽ tự động kiểm tra và giải ngân idempotent.
          </AppText>
          <AppButton onPress={() => {
            signaturePadRef.current?.clear();
            setSignatureVisible(true);
          }} style={{ marginTop: 12 }}>
            Ký hợp đồng
          </AppButton>
        </InfoCard>
      )}
      <Modal
        animationType="slide"
        onRequestClose={() => setSignatureVisible(false)}
        transparent
        visible={signatureVisible}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ backgroundColor: '#00000080', flex: 1, justifyContent: 'flex-end' }}
        >
          <View style={{ backgroundColor: theme.surface, borderColor: theme.border, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: 12, padding: 20 }}>
            <AppText variant="title">Ký hợp đồng vay</AppText>
            <AppText color="mutedForeground" variant="caption">Vẽ chữ ký trong vùng bên dưới để xác nhận.</AppText>
            <LoanSignaturePad
              backgroundColor={theme.input}
              borderColor={theme.border}
              ref={signaturePadRef}
              strokeColor={theme.foreground}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <AppButton
                containerStyle={{ flex: 1 }}
                onPress={() => signaturePadRef.current?.clear()}
                style={{ backgroundColor: theme.input, borderColor: theme.border, borderWidth: 1 }}
                textStyle={{ color: theme.foreground }}
              >
                Xóa chữ ký
              </AppButton>
              <AppButton containerStyle={{ flex: 1 }} disabled={signing} loading={signing} onPress={() => void sign()}>
                Xác nhận
              </AppButton>
            </View>
            <AppButton
              onPress={() => setSignatureVisible(false)}
              style={{ backgroundColor: theme.input, borderColor: theme.border, borderWidth: 1 }}
              textStyle={{ color: theme.foreground }}
            >
              Thoát
            </AppButton>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </AppScreen>
  );
}
