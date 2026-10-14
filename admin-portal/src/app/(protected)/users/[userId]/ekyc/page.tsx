"use client";
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/auth-context';
import { apiRequest } from '@/services/api-client';
import { PageContainer } from '@/components/layout/page-container';
export default function UserEkycReviewPage() {
 const { userId } = useParams<{ userId: string }>();
 const { accessToken } = useAuth(); const router = useRouter();
 const [error, setError] = useState('');
 useEffect(() => {
  let cancelled = false;
  if (accessToken) void apiRequest<{ profileId: string | null }>(`/api/v1/admin/ekyc/users/${encodeURIComponent(userId)}/review`, { accessToken })
   .then(({ profileId }) => { if (!cancelled) { if (profileId) router.replace(`/ekyc-reviews/${encodeURIComponent(profileId)}`); else setError('Người dùng chưa có hồ sơ eKYC.'); } })
   .catch((caught) => { if (!cancelled) setError(caught instanceof Error ? caught.message : 'Không tải được hồ sơ eKYC.'); });
  return () => { cancelled = true; };
 }, [accessToken, userId, router]);
 return <PageContainer><p role={error ? 'alert' : 'status'}>{error || 'Đang xác định hồ sơ eKYC…'}</p></PageContainer>;
}
