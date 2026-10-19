import { SectionCard } from '@/components/cards/section-card';
export function LocalizationSection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="Ngôn ngữ và định dạng" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">Thay đổi ngôn ngữ tại Giao diện. Định dạng nghiệp vụ dùng múi giờ Việt Nam và VND.</p></SectionCard>;
}
