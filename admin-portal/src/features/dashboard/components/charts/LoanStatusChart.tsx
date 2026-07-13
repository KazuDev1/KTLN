"use client";

import React, { useEffect, useState } from "react";
import {
  PieChart,
  Pie,
  Cell,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { Download } from "lucide-react";
import { mockLoanStatusData, type LoanStatusData } from "./mock-dashboard";
import { ChartSkeleton, ChartEmptyState, CustomTooltip } from "./chart-states";

export function LoanStatusChart({
  data = mockLoanStatusData,
  isLoading = false,
}: {
  data?: LoanStatusData[];
  isLoading?: boolean;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const handle = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(handle);
  }, []);

  const totalValue = data.reduce((acc, curr) => acc + curr.value, 0);

  return (
    <SectionCard
      title="Loan Status Distribution"
      description="Active lending portfolio segmented by operational status"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" className="h-8 text-[11px] lg:text-xs">
            Filter
          </Button>
          <Button size="icon" variant="outline" className="h-8 w-8" aria-label="Export status data">
            <Download className="h-3.5 w-3.5" />
          </Button>
        </div>
      }
    >
      <div className="w-full h-[280px] mt-4 flex flex-col sm:flex-row items-center justify-between gap-6">
        {isLoading || !mounted ? (
          <div className="w-full h-full flex items-center justify-center">
            <ChartSkeleton />
          </div>
        ) : !data || data.length === 0 ? (
          <ChartEmptyState message="No portfolio distribution data" />
        ) : (
          <>
            <div className="relative w-full sm:w-[50%] h-[200px] sm:h-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    content={<CustomTooltip />}
                  />
                  <Pie
                    data={data}
                    cx="50%"
                    cy="50%"
                    innerRadius="68%"
                    outerRadius="86%"
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {data.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} stroke="transparent" />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              {/* Center Total Count Label */}
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Total</span>
                <span className="text-xl font-bold text-foreground tabular-nums mt-0.5">{totalValue}</span>
              </div>
            </div>

            {/* Custom Interactive Legend */}
            <div className="w-full sm:w-[45%] flex flex-col gap-2.5 py-2">
              {data.map((item, index) => {
                const percentage = totalValue > 0 ? ((item.value / totalValue) * 100).toFixed(0) : "0";
                return (
                  <div key={index} className="flex items-center text-xs justify-between group/legend">
                    <div className="flex items-center gap-2">
                      <span 
                        className="w-2.5 h-2.5 rounded-full shrink-0" 
                        style={{ backgroundColor: item.color }} 
                      />
                      <span className="text-muted-foreground font-medium group-hover/legend:text-foreground transition-colors duration-150">
                        {item.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-right">
                      <span className="font-semibold text-foreground tabular-nums">
                        {item.value}
                      </span>
                      <span className="text-[10px] text-muted-foreground tabular-nums w-8">
                        {percentage}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </SectionCard>
  );
}
