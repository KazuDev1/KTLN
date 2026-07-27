import { useRouter } from 'expo-router';
import { CheckCircle2, IdCard, ScanFace, ShieldCheck, Upload } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AppScreen, InfoCard, ListRow, StatusBadge } from '@/components/finance/finance-ui';
import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useTheme } from '@/hooks/use-theme';

export function IdentityIntroScreen() {
  const router = useRouter();

  return (
    <AppScreen backHref="/home" title="Xác minh danh tính" subtitle="Bảo vệ tài khoản và mở khóa đầy đủ tính năng">
      <InfoCard>
        <ShieldCheck size={34} />
        <AppText variant="title">Tại sao cần xác minh?</AppText>
        <AppText color="mutedForeground" variant="body">
          Xác minh danh tính giúp bảo vệ tài khoản, tuân thủ quy định và tạo niềm tin cho hoạt động vay và đầu tư.
        </AppText>
      </InfoCard>
      <InfoCard>
        <ListRow icon={IdCard} subtitle="CCCD còn hiệu lực" title="Giấy tờ được chấp nhận" />
        <ListRow icon={ScanFace} subtitle="Ảnh chụp khuôn mặt rõ nét" title="Xác thực khuôn mặt" />
        <ListRow icon={ShieldCheck} subtitle="Thông tin được mã hóa và bảo mật" title="Bảo vệ dữ liệu" />
      </InfoCard>
      <AppButton onPress={() => router.push('/identity-verification')}>Bắt đầu xác minh</AppButton>
    </AppScreen>
  );
}

export function IdentityVerificationScreen() {
  const router = useRouter();
  const [name, setName] = useState('Nguyễn Minh Khang');
  const [idNumber, setIdNumber] = useState('');
  const valid = name.trim().length > 1 && idNumber.length >= 9;

  return (
    <AppScreen backHref="/identity-intro" title="Thông tin xác minh" subtitle="Bước 1/2 · Thông tin cá nhân và giấy tờ">
      <InfoCard>
        <AppInput label="Họ và tên" onChangeText={setName} value={name} />
        <AppInput inputMode="numeric" keyboardType="numeric" label="Số căn cước công dân" onChangeText={setIdNumber} placeholder="Nhập 12 chữ số" value={idNumber} />
        <AppInput label="Ngày sinh" placeholder="DD/MM/YYYY" />
        <AppInput label="Địa chỉ thường trú" placeholder="Số nhà, phường/xã, tỉnh/thành" />
      </InfoCard>
      <InfoCard>
        <ListRow icon={Upload} subtitle="JPG, PNG, tối đa 10MB" title="Mặt trước CCCD" value="Tải lên" />
        <ListRow icon={Upload} subtitle="JPG, PNG, tối đa 10MB" title="Mặt sau CCCD" value="Tải lên" />
        <ListRow icon={ScanFace} subtitle="Đặt khuôn mặt trong khung hình" title="Ảnh chân dung" value="Chụp ảnh" />
      </InfoCard>
      <AppButton disabled={!valid} onPress={() => router.push('/identity-result')}>
        Gửi thông tin xác minh
      </AppButton>
    </AppScreen>
  );
}

export function IdentityResultScreen() {
  const router = useRouter();
  const theme = useTheme();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  return (
    <AppScreen title="Kết quả xác minh">
      <InfoCard style={styles.result}>
        <CheckCircle2 color={theme.success} size={46} />
        <AppText variant="title">Hồ sơ đã được duyệt</AppText>
        <AppText color="mutedForeground" style={styles.center} variant="body">
          Danh tính của bạn đã được xác minh. Bạn có thể sử dụng đầy đủ tính năng vay và đầu tư.
        </AppText>
        <StatusBadge label="Đã xác minh" tone="success" />
      </InfoCard>
      <AppButton onPress={() => router.replace(isAuthenticated ? '/home' : '/login')}>
        {isAuthenticated ? 'Về trang chủ' : 'Đăng nhập để tiếp tục'}
      </AppButton>
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  result: { alignItems: 'center' },
});
