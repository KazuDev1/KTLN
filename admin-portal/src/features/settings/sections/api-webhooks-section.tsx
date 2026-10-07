import { SectionCard } from '@/components/cards/section-card';
export function ApiWebhooksSection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="API / Webhooks" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">Chưa hỗ trợ quản lý API key và webhook. Không có thao tác tạo hoặc đổi key.</p></SectionCard>;
}
