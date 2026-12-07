"use client";

import { cn } from "@/lib/utils";

type VoiceActivityBarsProps = {
  level: number;
  className?: string;
};

export function VoiceActivityBars({
  level,
  className,
}: VoiceActivityBarsProps) {
  const active = level > 0.01;
  const h1 = active ? Math.round(5 + level * 7) : 3;
  const h2 = active ? Math.round(7 + level * 11) : 3;
  const h3 = active ? Math.round(4 + level * 6) : 3;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex h-4 items-center gap-[2.5px] transition-opacity duration-150",
        active ? "opacity-100" : "opacity-0",
        className
      )}
    >
      <span
        className="w-[3px] rounded-full bg-emerald-400 transition-[height] duration-100 ease-out"
        style={{ height: `${h1}px` }}
      />
      <span
        className="w-[3px] rounded-full bg-emerald-400 transition-[height] duration-100 ease-out"
        style={{ height: `${h2}px` }}
      />
      <span
        className="w-[3px] rounded-full bg-emerald-400 transition-[height] duration-100 ease-out"
        style={{ height: `${h3}px` }}
      />
    </span>
  );
}
