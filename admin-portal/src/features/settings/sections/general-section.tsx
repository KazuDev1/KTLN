import { SectionCard } from '@/components/cards/section-card';
export function GeneralSection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="Cấu hình chung" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">Các tùy chọn này chưa tác động đến hệ thống đang chạy. Ngày nghiệp vụ hiển thị theo Việt Nam, tiền tệ VND.</p></SectionCard>;
}
