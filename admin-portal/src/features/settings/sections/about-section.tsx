import { SectionCard } from '@/components/cards/section-card';
export function AboutSection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="Thông tin phiên bản" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">Chưa có dữ liệu phiên bản triển khai đã xác minh.</p></SectionCard>;
}
