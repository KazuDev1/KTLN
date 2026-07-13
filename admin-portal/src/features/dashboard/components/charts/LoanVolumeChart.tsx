"use client";

import React, { useEffect, useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { mockLoanVolumeData, type LoanVolumeData } from "./mock-dashboard";
import { ChartSkeleton, ChartEmptyState, CustomTooltip } from "./chart-states";

export function LoanVolumeChart({
  data = mockLoanVolumeData,
  isLoading = false,
}: {
  data?: LoanVolumeData[];
  isLoading?: boolean;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const handle = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(handle);
  }, []);

  const formatYAxis = (value: number) => {
    return `$${(value / 1000000).toFixed(0)}M`;
  };

  const formatTooltip = (value: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(value);
  };

  return (
    <SectionCard
      title="Loan Volume Trend"
      description="Monthly disbursement volume tracking across the fiscal year"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" className="h-8 text-[11px] lg:text-xs">
            Filter
          </Button>
          <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Export data">
            <Download className="h-3.5 w-3.5" />
          </Button>
        </div>
      }
    >
      <div className="w-full h-[280px] mt-4">
        {isLoading || !mounted ? (
          <ChartSkeleton />
        ) : !data || data.length === 0 ? (
          <ChartEmptyState message="No disbursement data recorded" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={data}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
              <CartesianGrid 
                vertical={false} 
                stroke="var(--border)" 
                strokeDasharray="4 4" 
                opacity={0.35}
              />
              <XAxis
                dataKey="month"
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                dy={8}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                tickFormatter={formatYAxis}
                dx={-8}
              />
              <Tooltip
                content={
                  <CustomTooltip 
                    formatter={formatTooltip} 
                  />
                }
                cursor={{ stroke: "var(--border)", strokeWidth: 1, strokeDasharray: "4 4" }}
              />
              <Line
                name="Disbursed Volume"
                type="monotone"
                dataKey="volume"
                stroke="var(--info)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 0, fill: "var(--info)" }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </SectionCard>
  );
}
