import { SectionCard } from '@/components/cards/section-card';
export function SystemSection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="Thông tin hệ thống" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">Chưa có nguồn xác minh thông tin phiên bản và triển khai hệ thống.</p></SectionCard>;
}
