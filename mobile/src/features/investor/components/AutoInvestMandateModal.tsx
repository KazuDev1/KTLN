import { modernBankingColors } from '@/theme/tokens';
import React from 'react';
import { Modal, ScrollView, TouchableOpacity, View } from 'react-native';
import { FileText, X } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { styles } from '@/styles/auto-invest-confirmation-screen.styles';

type AutoInvestMandateModalProps = {
  onClose: () => void;
  primaryColor: string;
  visible: boolean;
};

export function AutoInvestMandateModal({
  onClose,
  primaryColor,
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
              <AppText style={styles.docSubTitle}>Số: PERA/P2P-MANDATE/2026</AppText>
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
              Bên A ủy quyền cho hệ thống thuật toán của Bên B thay mặt Bên A tự động tìm kiếm, khớp lệnh và ký điện
              tử tham gia Hợp đồng vay trực tiếp với Bên vay theo Bộ luật Dân sự khi khoản vay đáp ứng 100% các tiêu chí:
            </AppText>
            <AppText style={styles.docBulletItem}>
              • Tổng hạn mức đầu tư tối đa: Không vượt quá ngân sách đã thiết lập.
            </AppText>
            <AppText style={styles.docBulletItem}>
              • Lãi suất danh nghĩa: Nằm trong dải lãi suất tối thiểu và tối đa đã cấu hình.
            </AppText>
            <AppText style={styles.docBulletItem}>
              • Kỳ hạn vay và Phân hạng rủi ro tín dụng: Đúng theo các tiêu chí Bên A đã phê duyệt.
            </AppText>

            <AppText style={styles.docSectionTitle}>Điều 3. Dòng tiền & Chữ ký số</AppText>
            <AppText style={styles.docParagraph}>
              Toàn bộ dòng tiền cho vay được luân chuyển an toàn thông qua Ngân hàng thương mại / Trung gian thanh toán
              liên kết, tách bạch hoàn toàn với tài khoản của PERA. Hệ thống đóng dấu chứng thực công nghệ cho giao
              dịch nhằm phục vụ đối soát và lưu trữ bằng chứng điện tử.
            </AppText>

            <AppText style={styles.docSectionTitle}>Điều 4. Quyền chấm dứt và Hủy bỏ ủy quyền</AppText>
            <AppText style={styles.docParagraph}>
              Bên A có toàn quyền tắt chế độ Đầu tư tự động hoặc thay đổi các tiêu chí bộ lọc bất kỳ lúc nào trên ứng
              dụng. Việc chấm dứt ủy quyền có hiệu lực ngay lập tức đối với các khoản vay chưa khớp lệnh.
            </AppText>

            <AppText style={styles.docSectionTitle}>Điều 5. Giá trị pháp lý của Chữ ký điện tử</AppText>
            <AppText style={styles.docParagraph}>
              Thỏa thuận này được xác lập dưới dạng thông điệp dữ liệu điện tử theo Luật Giao dịch điện tử, được bảo
              vệ thông qua xác thực bảo mật đa yếu tố (Mã PIN & Smart OTP).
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
