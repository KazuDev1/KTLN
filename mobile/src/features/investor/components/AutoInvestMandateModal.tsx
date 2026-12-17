import { modernBankingColors } from '@/theme/tokens';
import { Modal, ScrollView, TouchableOpacity, View } from 'react-native';
import { FileText, X } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { styles } from '@/styles/auto-invest-confirmation-screen.styles';

export type AutoInvestMandateSummary = {
  interestRateRange?: string;
  loanProducts?: string;
  mandateCode?: string;
  perBorrowerLimit?: string;
  perLoanAmount?: string;
  risks?: string;
  signedAt?: string;
  terms?: string;
  totalBudget?: string;
};

type AutoInvestMandateModalProps = {
  onClose: () => void;
  primaryColor: string;
  summary?: AutoInvestMandateSummary;
  visible: boolean;
};

export function AutoInvestMandateModal({
  onClose,
  primaryColor,
  summary,
  visible,
}: AutoInvestMandateModalProps) {
  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      transparent
      visible={visible}
    >
      <View style={styles.docModalOverlay}>
        <View style={styles.docModalCard}>
          <View style={styles.docModalHeader}>
            <View style={styles.docModalTitleRow}>
              <FileText color={primaryColor} size={18} />
              <AppText style={styles.docModalTitle}>Thỏa thuận ủy quyền công nghệ</AppText>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.docModalClose}>
              <X color={modernBankingColors.textSecondary} size={20} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.docModalScroll} showsVerticalScrollIndicator={false}>
            <View style={styles.docHeaderBox}>
              <AppText style={styles.docMainTitle}>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</AppText>
              <AppText style={styles.docSubTitle}>Độc lập - Tự do - Hạnh phúc</AppText>
              <AppText style={[styles.docMainTitle, { marginTop: 12, color: primaryColor }]}>
                THỎA THUẬN ỦY QUYỀN KHỚP LỆNH ĐẦU TƯ TỰ ĐỘNG
              </AppText>
              <AppText style={styles.docSubTitle}>
                Số: {summary?.mandateCode || 'PERA/P2P-MANDATE/2026'}
              </AppText>
            </View>

            <AppText style={styles.docSectionTitle}>Điều 1. Các bên tham gia thỏa thuận</AppText>
            <AppText style={styles.docParagraph}>
              <AppText style={{ fontWeight: '700' }}>Bên A (Bên ủy quyền): </AppText>
              Nhà đầu tư đã hoàn tất định danh điện tử (eKYC) trên ứng dụng PERA.
            </AppText>
            <AppText style={styles.docParagraph}>
              <AppText style={{ fontWeight: '700' }}>Bên B (Bên nhận ủy quyền): </AppText>
              PERA - Nền tảng công nghệ kết nối cho vay ngang hàng (P2P Lending).
            </AppText>

            <AppText style={styles.docSectionTitle}>Điều 2. Phạm vi ủy quyền công nghệ khớp lệnh</AppText>
            <AppText style={styles.docParagraph}>
              Bên A ủy quyền cho hệ thống thuật toán của Bên B thay mặt Bên A tự động tìm kiếm, khớp lệnh và xác nhận
              tham gia Hợp đồng vay trực tiếp với Bên vay theo Bộ luật Dân sự khi khoản vay đáp ứng 100% các tiêu chí:
            </AppText>
            <AppText style={styles.docBulletItem}>
              • Trần tổng dư nợ ủy quyền: {summary?.totalBudget ? `${summary.totalBudget} VND` : 'Theo hạn mức đã thiết lập'} (không phong tỏa số dư ví; vốn thu hồi tiếp tục quay vòng trong trần này).
            </AppText>
            <AppText style={styles.docBulletItem}>
              • Hạn mức mỗi khoản / mỗi người vay: {summary?.perLoanAmount ? `${summary.perLoanAmount} VND` : '—'} / {summary?.perBorrowerLimit ? `${summary.perBorrowerLimit} VND` : '—'}.
            </AppText>
            <AppText style={styles.docBulletItem}>
              • Lãi suất danh nghĩa: {summary?.interestRateRange || 'Trong dải lãi suất đã cấu hình'}.
            </AppText>
            <AppText style={styles.docBulletItem}>
              • Kỳ hạn & Phân hạng rủi ro: {summary?.terms || '—'} · Rủi ro: {summary?.risks || '—'}.
            </AppText>
            {summary?.loanProducts ? (
              <AppText style={styles.docBulletItem}>
                • Sản phẩm vay áp dụng: {summary.loanProducts}.
              </AppText>
            ) : null}

            <AppText style={styles.docSectionTitle}>Điều 3. Dòng tiền & Chữ ký điện tử</AppText>
            <AppText style={styles.docParagraph}>
              Toàn bộ dòng tiền cho vay được trích trực tiếp từ số dư khả dụng trên tài khoản tiết kiệm liên kết của
              Bên A chỉ tại thời điểm khớp lệnh thành công, tách bạch hoàn toàn với tài khoản của PERA.
            </AppText>

            <AppText style={styles.docSectionTitle}>Điều 4. Quyền tạm dừng, chỉnh sửa và hủy bỏ ủy quyền</AppText>
            <AppText style={styles.docParagraph}>
              Bên A có toàn quyền tạm dừng, chỉnh sửa tiêu chí hoặc hủy bỏ ủy quyền bất kỳ lúc nào trên ứng dụng. Việc
              chấm dứt có hiệu lực ngay với các khoản vay chưa khớp lệnh; các khoản đã khớp tiếp tục vận hành đến tất toán.
            </AppText>

            <AppText style={styles.docSectionTitle}>Điều 5. Giá trị pháp lý của Chữ ký điện tử</AppText>
            <AppText style={styles.docParagraph}>
              Thỏa thuận này được xác lập dưới dạng thông điệp dữ liệu điện tử theo Luật Giao dịch điện tử, được bảo
              vệ thông qua xác thực đa yếu tố (Mã PIN & Smart OTP).
              {summary?.signedAt ? ` Thời điểm xác thực: ${summary.signedAt}.` : ''}
            </AppText>
          </ScrollView>

          <View style={styles.docModalFooter}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onClose}
              style={[styles.docCloseButton, { backgroundColor: primaryColor }]}
            >
              <AppText style={styles.docCloseButtonText}>Đóng</AppText>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
