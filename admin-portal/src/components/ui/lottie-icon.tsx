"use client";

import { useEffect, useRef } from "react";
import type { AnimationItem } from "lottie-web";
import { cn } from "@/lib/utils";

type LottieIconProps = {
  animationData: object;
  className?: string;
  /** Frame rendered statically when prefers-reduced-motion is active. */
  reducedMotionFrame?: number;
};

/** Renders a client-side Lottie SVG icon with cleanup and reduced-motion support. */
export function LottieIcon({
  animationData,
  className,
  reducedMotionFrame = 0,
}: LottieIconProps) {
  const containerRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let animation: AnimationItem | null = null;

    void import("lottie-web").then(({ default: lottie }) => {
      if (cancelled) return;
      container.replaceChildren();
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      animation = lottie.loadAnimation({
        container,
        renderer: "svg",
        loop: !reducedMotion,
        autoplay: !reducedMotion,
        animationData,
        rendererSettings: {
          preserveAspectRatio: "xMidYMid meet",
        },
      });
      if (reducedMotion && reducedMotionFrame > 0) {
        animation.goToAndStop(reducedMotionFrame, true);
      }
    });

    return () => {
      cancelled = true;
      animation?.destroy();
      container.replaceChildren();
    };
  }, [animationData, reducedMotionFrame]);

  return (
    <span
      ref={containerRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none block shrink-0 select-none [&>svg]:size-full",
        className,
      )}
    />
  );
}
