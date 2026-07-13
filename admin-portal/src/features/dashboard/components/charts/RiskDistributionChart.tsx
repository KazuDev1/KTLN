"use client";

import React, { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  ResponsiveContainer,
} from "recharts";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { mockRiskDistributionData, type RiskDistributionData } from "./mock-dashboard";
import { ChartSkeleton, ChartEmptyState, CustomTooltip } from "./chart-states";

export function RiskDistributionChart({
  data = mockRiskDistributionData,
  isLoading = false,
}: {
  data?: RiskDistributionData[];
  isLoading?: boolean;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const handle = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(handle);
  }, []);

  return (
    <SectionCard
      title="Risk Level Distribution"
      description="Borrower portfolio counts classified by aggregate credit risk profile"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" className="h-8 text-[11px] lg:text-xs">
            Filter
          </Button>
          <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Export risk distribution data">
            <Download className="h-3.5 w-3.5" />
          </Button>
        </div>
      }
    >
      <div className="w-full h-[280px] mt-4">
        {isLoading || !mounted ? (
          <ChartSkeleton />
        ) : !data || data.length === 0 ? (
          <ChartEmptyState message="No risk profile records" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              layout="vertical"
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
              <CartesianGrid 
                horizontal={false} 
                stroke="var(--border)" 
                strokeDasharray="4 4" 
                opacity={0.35}
              />
              <XAxis
                type="number"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
              />
              <YAxis
                dataKey="level"
                type="category"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 10, fontWeight: 500 }}
                dx={-4}
              />
              <Tooltip
                content={<CustomTooltip />}
                cursor={{ fill: "var(--muted)", opacity: 0.15 }}
              />
              <Bar
                name="Accounts"
                dataKey="count"
                radius={[0, 4, 4, 0]}
                barSize={16}
              >
                {data.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </SectionCard>
  );
}
