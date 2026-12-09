import { modernBankingColors } from '@/theme/tokens';
import { ShieldCheck, X } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { useAppTheme } from '@/theme/theme-provider';

export type AuthLegalTab = 'terms' | 'privacy';

const LEGAL_CONTENT: Record<
  AuthLegalTab,
  { title: string; sections: { heading: string; body: string }[] }
> = {
  terms: {
    title: 'Điều khoản sử dụng PERA',
    sections: [
      {
        heading: '1. Phạm vi dịch vụ',
        body: 'PERA cung cấp nền tảng kết nối Người vay và Nhà đầu tư P2P Lending minh bạch, tuân thủ quy định xác thực danh tính (eKYC) và ký số điện tử.',
      },
      {
        heading: '2. Trách nhiệm tài khoản',
        body: 'Người dùng cam kết cung cấp số điện thoại, thông tin cá nhân chính xác và bảo mật mật khẩu, mã PIN giao dịch cũng như Smart OTP trên thiết bị.',
      },
      {
        heading: '3. Giao dịch & hợp đồng điện tử',
        body: 'Mọi yêu cầu vay vốn, góp vốn đầu tư và trả nợ trên ứng dụng đều được ghi nhận nhật ký kiểm toán và chữ ký điện tử có giá trị đối chiếu.',
      },
    ],
  },
  privacy: {
    title: 'Chính sách bảo mật PERA',
    sections: [
      {
        heading: '1. Dữ liệu thu thập',
        body: 'Ứng dụng thu thập số điện thoại đăng ký, thông tin định danh eKYC (CCCD, ảnh chân dung) và thông tin tài chính phục vụ chấm điểm tín dụng.',
      },
      {
        heading: '2. Lưu trữ & mã hóa',
        body: 'Thông tin nhạy cảm và phiên đăng nhập được bảo vệ bằng cơ chế lưu trữ an toàn trên thiết bị và truyền tải qua kết nối mã hóa.',
      },
      {
        heading: '3. Quyền kiểm soát dữ liệu',
        body: 'Bạn có thể kiểm tra trạng thái xác thực, quản lý thiết lập bảo mật sinh trắc học, Smart OTP và đổi mật khẩu bất cứ lúc nào trong phần Tài khoản.',
      },
    ],
  },
};

export function AuthLegalModal({
  visible,
  tab,
  onClose,
}: {
  visible: boolean;
  tab: AuthLegalTab;
  onClose: () => void;
}) {
  const { theme } = useAppTheme();
  const insets = useSafeAreaInsets();
  const doc = LEGAL_CONTENT[tab];

  return (
    <Modal
      animationType="fade"
      navigationBarTranslucent
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <View style={[styles.backdrop, { backgroundColor: theme.overlay }]}>
        <Pressable accessibilityRole="button" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={[styles.iconWrap, { backgroundColor: theme.primaryLight }]}>
                <ShieldCheck color={theme.primary} size={18} strokeWidth={2.2} />
              </View>
              <AppText style={[styles.title, { color: theme.foreground }]}>{doc.title}</AppText>
            </View>
            <Pressable
              accessibilityLabel="Đóng"
              accessibilityRole="button"
              hitSlop={8}
              onPress={onClose}
              style={[styles.closeButton, { backgroundColor: theme.input, borderColor: theme.border }]}
            >
              <X color={theme.mutedForeground} size={16} strokeWidth={2.2} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} style={styles.scroll}>
            <View style={styles.sections}>
              {doc.sections.map((section) => (
                <View key={section.heading} style={styles.section}>
                  <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>
                    {section.heading}
                  </AppText>
                  <AppText style={[styles.sectionBody, { color: theme.mutedForeground }]}>
                    {section.body}
                  </AppText>
                </View>
              ))}
            </View>
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [
              styles.confirmButton,
              { backgroundColor: theme.primaryButton, opacity: pressed ? 0.88 : 1 },
            ]}
          >
            <AppText style={styles.confirmButtonText}>Đã hiểu</AppText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  card: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    maxHeight: '78%',
    paddingHorizontal: 20,
    paddingTop: 16,
    width: '100%',
  },
  header: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  titleRow: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 10,
    minWidth: 0,
  },
  iconWrap: {
    alignItems: 'center',
    borderRadius: 10,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  title: {
    flex: 1,
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  closeButton: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  scroll: {
    marginBottom: 16,
  },
  sections: {
    gap: 14,
  },
  section: {
    gap: 4,
  },
  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
  sectionBody: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  confirmButton: {
    alignItems: 'center',
    borderRadius: 10,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    width: '100%',
  },
  confirmButtonText: {
    color: modernBankingColors.white,
    flexShrink: 1,
    fontSize: 14.5,
    fontWeight: '700',
    lineHeight: 20,
    textAlign: 'center',
  },
});
