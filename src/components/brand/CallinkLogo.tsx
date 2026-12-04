import { cn } from "@/lib/utils";

type CallinkMarkProps = {
  className?: string;
  title?: string;
};

export function CallinkMark({ className, title = "Callink" }: CallinkMarkProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-[30%] bg-primary text-primary-foreground shadow-[0_1px_0_0_rgba(255,255,255,0.25)_inset,0_6px_18px_-8px_rgba(39,58,72,0.45)]",
        className
      )}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
      aria-label={title}
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        className="size-[62%]"
        aria-hidden="true"
      >
        <path
          d="M7 10.4A4.4 4.4 0 0 1 11.4 6h9.2A4.4 4.4 0 0 1 25 10.4v7.2a4.4 4.4 0 0 1-4.4 4.4h-4.9l-4.6 3.4a1 1 0 0 1-1.6-.8V22h-.1A4.4 4.4 0 0 1 7 17.6v-7.2Z"
          fill="currentColor"
        />
        <circle cx="12.2" cy="14" r="1.55" fill="var(--brand)" />
        <circle cx="16" cy="14" r="1.55" fill="var(--brand)" />
        <circle cx="19.8" cy="14" r="1.55" fill="var(--brand)" />
      </svg>
    </span>
  );
}

type CallinkWordmarkProps = {
  className?: string;
  markClassName?: string;
  subtitle?: string;
};

export function CallinkWordmark({
  className,
  markClassName,
  subtitle,
}: CallinkWordmarkProps) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <CallinkMark className={cn("size-9", markClassName)} />
      <div className="min-w-0 leading-tight">
        <p className="truncate text-[15px] font-bold tracking-tight text-foreground">
          Callink
        </p>
        {subtitle ? (
          <p className="truncate text-[11px] font-medium text-muted-foreground">
            {subtitle}
          </p>
        ) : null}
      </div>
    </div>
  );
}
