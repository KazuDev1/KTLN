import { Suspense } from "react";
import { DashboardOverview } from "@/features/analytics/dashboard-overview";
import { DashboardSkeleton } from "@/features/analytics/data-status";
import { PageContainer } from "@/components/layout/page-container";
export default function DashboardPage() { return <Suspense fallback={<PageContainer><DashboardSkeleton/></PageContainer>}><DashboardOverview/></Suspense>; }
