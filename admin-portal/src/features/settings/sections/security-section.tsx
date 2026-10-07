import { SectionCard } from '@/components/cards/section-card';
export function SecuritySection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="Bảo mật" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">MFA, giới hạn phiên và timeout cấu hình chưa được nối vào staff auth. Không thể thay đổi tại đây.</p></SectionCard>;
}
