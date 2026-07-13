"use client";

import React, { useEffect, useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { mockCashFlowData, type CashFlowData } from "./mock-dashboard";
import { ChartSkeleton, ChartEmptyState, CustomTooltip } from "./chart-states";

export function CashFlowChart({
  data = mockCashFlowData,
  isLoading = false,
}: {
  data?: CashFlowData[];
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
      title="Monthly Cash Flow"
      description="Comparative analysis of capital disbursements versus client repayments"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" className="h-8 text-[11px] lg:text-xs">
            Filter
          </Button>
          <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Export cash flow data">
            <Download className="h-3.5 w-3.5" />
          </Button>
        </div>
      }
    >
      <div className="w-full h-[280px] mt-4">
        {isLoading || !mounted ? (
          <ChartSkeleton />
        ) : !data || data.length === 0 ? (
          <ChartEmptyState message="No cash flow trends recorded" />
        ) : (
          <div className="w-full h-full flex flex-col justify-between">
            <div className="flex-1">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={data}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="disbursedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--info)" stopOpacity={0.12} />
                      <stop offset="95%" stopColor="var(--info)" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="repaidGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="var(--success)" stopOpacity={0.12} />
                      <stop offset="95%" stopColor="var(--success)" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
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
                  <Area
                    name="Loan Disbursed"
                    type="monotone"
                    dataKey="disbursed"
                    stroke="var(--info)"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#disbursedGrad)"
                  />
                  <Area
                    name="Loan Repaid"
                    type="monotone"
                    dataKey="repaid"
                    stroke="var(--success)"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#repaidGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            {/* Custom Bottom Legend */}
            <div className="flex justify-center items-center gap-6 mt-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-sm bg-info" />
                <span className="text-muted-foreground font-medium">Loan Disbursed</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-sm bg-success" />
                <span className="text-muted-foreground font-medium">Loan Repaid</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
