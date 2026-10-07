import { SectionCard } from '@/components/cards/section-card';
export function AuthenticationSection(_props: { onDirtyChange?: (dirty: boolean) => void }) {
  void _props;
 return <SectionCard title="Xác thực" description="Chưa hỗ trợ"><p className="text-sm text-muted-foreground">Staff auth hiện dùng TTL của backend. MFA và single session chưa được hỗ trợ.</p></SectionCard>;
}
