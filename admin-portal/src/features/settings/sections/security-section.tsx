import { SectionCard } from '@/components/cards/section-card';
export function SecuritySection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="Bảo mật" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">Xác thực nhiều lớp, giới hạn phiên và thời gian chờ chưa được áp dụng vào đăng nhập nhân viên. Không thể thay đổi tại đây.</p></SectionCard>;
}
