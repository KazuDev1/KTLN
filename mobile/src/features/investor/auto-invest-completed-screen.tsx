import { modernBankingColors } from '@/theme/tokens';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, FileCheck, FileText, ShieldCheck, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { styles } from '@/styles/auto-invest-completed-screen.styles';
import { useAppTheme } from '@/theme/theme-provider';

type CompletedParams = {
  autoReinvest?: string;
  budget?: string;
  mandateCode?: string;
  maximumRate?: string;
  minimumRate?: string;
  perBorrower?: string;
  perLoan?: string;
  loanProductIds?: string;
  riskLevels?: string;
  signedAt?: string;
  termRanges?: string;
};

export function AutoInvestCompletedScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { mode, theme } = useAppTheme();
  const isDark = mode === 'dark';
  const params = useLocalSearchParams<CompletedParams>();

  const [docModalVisible, setDocModalVisible] = useState(false);

  const mandateCode =
    params.mandateCode ||
    `AUT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-882319`;
  const signedDate = params.signedAt ? new Date(params.signedAt) : new Date();
  const formattedSignedAt = `${signedDate.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })} - ${signedDate.toLocaleDateString('vi-VN')}`;

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/home');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={handleBack}
        subtitle="Bước 3/3: Biên nhận ủy quyền"
        title="Hoàn tất thiết lập"
      />

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.successContent}>
          <View style={[styles.successIconOuter, { backgroundColor: `${theme.primary}18` }]}>
            <View style={[styles.successIcon, { backgroundColor: theme.primary }]}>
              <Check color={modernBankingColors.white} size={34} strokeWidth={3} />
            </View>
          </View>

          <AppText style={styles.title}>Thiết lập & Ký hợp đồng thành công!</AppText>
          <AppText style={styles.description}>
            Hợp đồng khung ủy quyền đã có hiệu lực. Hệ thống sẽ tự động tìm kiếm và giải ngân vào các khoản vay phù hợp
            với tiêu chí của bạn.
          </AppText>

          {/* Signed Standing Mandate Receipt Card */}
          <View style={styles.receiptCard}>
            <View style={styles.receiptHeader}>
              <View style={styles.receiptHeaderLeft}>
                <View style={[styles.receiptIconWrap, { backgroundColor: `${theme.primary}18` }]}>
                  <FileCheck color={theme.primary} size={17} />
                </View>
                <AppText style={styles.receiptTitle}>Biên nhận Hợp đồng ủy quyền</AppText>
              </View>
              <View style={styles.stampBadge}>
                <AppText style={styles.stampBadgeText}>ĐÃ KÝ ĐIỆN TỬ</AppText>
              </View>
            </View>

            <View style={styles.receiptRow}>
              <AppText style={styles.receiptLabel}>Mã số ủy quyền</AppText>
              <AppText style={styles.receiptValueMono}>{mandateCode}</AppText>
            </View>

            <View style={styles.receiptRow}>
              <AppText style={styles.receiptLabel}>Thời điểm ký</AppText>
              <AppText style={styles.receiptValue}>{formattedSignedAt}</AppText>
            </View>

            <View style={styles.receiptRow}>
              <AppText style={styles.receiptLabel}>Phương thức xác thực</AppText>
              <AppText style={styles.receiptValue}>Smart OTP & Mã PIN (Chống chối bỏ)</AppText>
            </View>

            <View style={styles.receiptRow}>
              <AppText style={styles.receiptLabel}>Cơ chế khớp lệnh</AppText>
              <AppText style={styles.receiptValue}>Giải ngân & Ký hợp đồng con tự động</AppText>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setDocModalVisible(true)}
              style={styles.viewSignedBtn}
            >
              <FileText color={theme.primary} size={15} />
              <AppText style={[styles.viewSignedBtnText, { color: theme.primary }]}>
                Xem văn bản Hợp đồng đã ký
              </AppText>
            </TouchableOpacity>
          </View>

          {/* Status Note */}
          <View style={[styles.statusCard, { borderColor: `${theme.primary}45` }]}>
            <View style={[styles.statusDot, { backgroundColor: theme.primary }]} />
            <View style={styles.statusCopy}>
              <AppText style={styles.statusTitle}>Đầu tư tự động đang hoạt động</AppText>
              <AppText style={styles.statusDescription}>
                Mỗi khi khớp lệnh thành công, hệ thống sẽ gửi thông báo và hóa đơn đầu tư kèm hợp đồng chi tiết vào danh
                mục của bạn.
              </AppText>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionContainer}>
            <Pressable
              onPress={() => router.replace('/home')}
              style={({ pressed }) => [
                styles.homeButton,
                { backgroundColor: theme.primary },
                pressed && styles.pressed,
              ]}
            >
              <AppText style={styles.homeButtonText}>Về trang chủ</AppText>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      {/* Signed Document Viewer Modal */}
      <Modal
        animationType="slide"
        onRequestClose={() => setDocModalVisible(false)}
        transparent
        visible={docModalVisible}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <FileCheck color={modernBankingColors.success} size={19} />
                <AppText style={styles.modalTitle}>Hợp đồng ủy quyền đã ký</AppText>
              </View>
              <TouchableOpacity
                onPress={() => setDocModalVisible(false)}
                style={styles.modalClose}
              >
                <X color={modernBankingColors.textSecondary} size={20} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {/* Digital Signature Stamp */}
              <View style={styles.digitalStampBox}>
                <View style={styles.digitalStampTitleRow}>
                  <ShieldCheck color="#16A34A" size={16} />
                  <AppText style={styles.digitalStampTitle}>CHỨNG THƯ ỦY QUYỀN CÔNG NGHỆ</AppText>
                </View>
                <AppText style={styles.digitalStampLine}>• Mã ủy quyền: {mandateCode}</AppText>
                <AppText style={styles.digitalStampLine}>• Bên ủy quyền: Nhà đầu tư (Xác thực qua Smart OTP)</AppText>
                <AppText style={styles.digitalStampLine}>• Thời gian xác thực: {formattedSignedAt}</AppText>
                <AppText style={styles.digitalStampLine}>
                  • Nền tảng tiếp nhận ủy quyền: PERA (Hệ thống kết nối P2P)
                </AppText>
              </View>

              <AppText style={{ fontSize: 14, fontWeight: '700', color: modernBankingColors.textPrimary, marginBottom: 8 }}>
                Tóm tắt nội dung thỏa thuận ủy quyền:
              </AppText>
              <AppText style={{ fontSize: 13, color: modernBankingColors.textSecondary, lineHeight: 19, marginBottom: 8 }}>
                1. Bên A (Bên cho vay) ủy quyền kỹ thuật cho Hệ thống PERA tự động gửi lệnh khớp và ký kết hợp đồng
                vay trực tiếp với Bên vay theo Bộ luật Dân sự khi khoản vay đáp ứng 100% bộ lọc tiêu chí đã cài đặt.
              </AppText>
              <AppText style={{ fontSize: 13, color: modernBankingColors.textSecondary, lineHeight: 19, marginBottom: 8 }}>
                2. Dòng tiền được xử lý qua Ngân hàng/Trung gian thanh toán liên kết, tách bạch hoàn toàn với PERA.
                Nền tảng xuất chứng nhận đầu tư và hợp đồng vay trực tiếp ngay khi khớp lệnh thành công.
              </AppText>
              <AppText style={{ fontSize: 13, color: modernBankingColors.textSecondary, lineHeight: 19, marginBottom: 8 }}>
                3. Thỏa thuận ủy quyền có hiệu lực kể từ thời điểm xác thực Smart OTP thành công cho đến khi Bên A chủ
                động bấm tắt chức năng Đầu tư tự động trên ứng dụng.
              </AppText>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setDocModalVisible(false)}
                style={[styles.modalFooterBtn, { backgroundColor: theme.primary }]}
              >
                <AppText style={styles.modalFooterBtnText}>Đóng</AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
