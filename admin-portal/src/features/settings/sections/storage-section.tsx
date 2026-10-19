import Link from 'next/link';
import { SectionCard } from '@/components/cards/section-card';
export function StorageSection() {
 return <SectionCard title="Lưu trữ" description="Dữ liệu từ dịch vụ lưu trữ"><Link href="/storage" className="text-primary underline">Mở danh mục lưu trữ thực tế</Link></SectionCard>;
}
