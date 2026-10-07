import { SectionCard } from '@/components/cards/section-card';
export function NotificationsSection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="Thông báo" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">Chưa hỗ trợ điều khiển gửi thông báo qua cấu hình này.</p></SectionCard>;
}
