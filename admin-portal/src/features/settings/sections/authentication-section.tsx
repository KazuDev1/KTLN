import { SectionCard } from '@/components/cards/section-card';
export function AuthenticationSection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="Xác thực" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">Phiên đăng nhập nhân viên dùng thời hạn do máy chủ quy định. Chưa hỗ trợ xác thực nhiều lớp và giới hạn một phiên đăng nhập.</p></SectionCard>;
}
