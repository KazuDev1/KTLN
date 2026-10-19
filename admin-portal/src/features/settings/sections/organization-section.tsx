import { SectionCard } from '@/components/cards/section-card';
export function OrganizationSection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="Tổ chức" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">Chưa có nguồn dữ liệu tổ chức, gói dịch vụ hoặc môi trường đã xác minh.</p></SectionCard>;
}
