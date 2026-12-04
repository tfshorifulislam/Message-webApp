import { MessageCircle } from "lucide-react";

export default function Loading() {
  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center bg-background px-4">
      {/* Center Logo */}
      <div className="flex flex-col items-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-primary">
          <MessageCircle
            className="h-11 w-11 text-primary-foreground"
            strokeWidth={2}
            fill="currentColor"
          />
        </div>

        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-foreground">
          Callink
        </h1>
      </div>

      {/* Bottom Loading Section */}
      <div className="absolute bottom-12 flex flex-col items-center gap-3">
        <div className="h-1 w-32 overflow-hidden rounded-full bg-muted">
          <div className="h-full w-1/2 animate-[progress_1.5s_ease-in-out_infinite] rounded-full bg-primary" />
        </div>

        <p className="text-xs font-medium tracking-wide text-muted-foreground">
          FROM CALLINK
        </p>
      </div>

      <style>{`
        @keyframes progress {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(200%); }
        }
      `}</style>
    </main>
  );
}