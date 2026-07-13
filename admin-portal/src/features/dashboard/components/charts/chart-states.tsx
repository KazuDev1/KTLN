import React from "react";

export function ChartSkeleton() {
  return (
    <div className="w-full h-[280px] flex flex-col justify-end gap-4 animate-pulse px-4 py-6">
      <div className="flex items-end gap-3 h-full w-full justify-between">
        <div className="w-full bg-muted/25 rounded-t h-[40%]" />
        <div className="w-full bg-muted/25 rounded-t h-[65%]" />
        <div className="w-full bg-muted/25 rounded-t h-[50%]" />
        <div className="w-full bg-muted/25 rounded-t h-[85%]" />
        <div className="w-full bg-muted/25 rounded-t h-[30%]" />
        <div className="w-full bg-muted/25 rounded-t h-[75%]" />
        <div className="w-full bg-muted/25 rounded-t h-[60%]" />
      </div>
    </div>
  );
}

export function ChartEmptyState({ message = "No data available" }: { message?: string }) {
  return (
    <div className="w-full h-[280px] flex flex-col items-center justify-center border border-dashed border-border bg-card/10 rounded-lg p-6 text-center">
      <p className="text-sm font-medium text-muted-foreground">{message}</p>
    </div>
  );
}

interface TooltipPayloadItem {
  color?: string;
  fill?: string;
  name: string;
  value: number;
}

interface CustomTooltipProps {
  active?: boolean;
  formatter?: (value: number) => string;
  label?: string;
  payload?: TooltipPayloadItem[];
}

export function CustomTooltip({ active, payload, label, formatter }: CustomTooltipProps) {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-lg border border-border bg-card/90 px-3 py-2.5 shadow-lg backdrop-blur-md text-[11px] lg:text-xs">
        {label && <p className="mb-1.5 font-semibold text-muted-foreground">{label}</p>}
        <div className="space-y-1">
          {payload.map((item, index) => (
            <div key={index} className="flex items-center gap-2 text-foreground font-medium">
              <span 
                className="inline-block w-2 h-2 rounded-full" 
                style={{ backgroundColor: item.color || item.fill }} 
              />
              <span>{item.name}:</span>
              <span className="font-semibold tabular-nums ml-auto">
                {formatter ? formatter(item.value) : String(item.value)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }
  return null;
}
