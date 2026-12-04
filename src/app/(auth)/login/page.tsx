"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle, Phone, ShieldCheck, Users, Video } from "lucide-react";

import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CallinkMark } from "@/components/brand/CallinkLogo";
import { loginWithGoogle } from "@/lib/api";
import { GoogleIcon } from "@/lib/google.icon";

const features = [
  { icon: MessageCircle, label: "Direct and group messaging" },
  { icon: Users, label: "Organized group conversations" },
  { icon: Phone, label: "Crisp audio calls" },
  { icon: Video, label: "Video calls that just work" },
];

export default function LoginPage() {
  const router = useRouter();
  const { status } = useAuth();
  const redirectedRef = useRef(false);

  const [authError, setAuthError] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    const errorParam = params.get("error");
    if (!errorParam) return null;
    switch (errorParam) {
      case "oauth_denied":
        return "Google sign-in was cancelled. Please try again.";
      case "email_not_verified":
        return "Your Google account email is not verified.";
      case "account_inactive":
        return "Your account is inactive. Please contact support.";
      default:
        return "Google sign-in failed. Please try again.";
    }
  });

  useEffect(() => {
    if (status === "authenticated" && !redirectedRef.current) {
      redirectedRef.current = true;
      router.replace("/");
    }
  }, [status, router]);

  const handleGoogleLogin = () => {
    setAuthError(null);
    loginWithGoogle();
  };

  const isChecking = status === "loading";

  return (
    <div className="grid min-h-dvh bg-background lg:grid-cols-2">
      {/* Brand panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-secondary p-12 text-secondary-foreground lg:flex xl:p-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-primary/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-16 size-80 rounded-full bg-primary/10 blur-3xl"
        />

        <div className="relative flex items-center gap-3">
          <CallinkMark className="size-11" />
          <span className="text-xl font-bold tracking-tight text-white">
            Callink
          </span>
        </div>

        <div className="relative max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-primary">
            <ShieldCheck className="size-3.5" />
            Simple. Private. Connected.
          </span>

          <h1 className="mt-5 text-balance text-4xl font-bold leading-[1.1] tracking-tight text-white xl:text-5xl">
            Conversations that feel close.
          </h1>

          <p className="mt-4 max-w-sm text-sm leading-7 text-white/65">
            A calm, fast home for your chats, groups, and calls. Everything you
            need to stay connected, without the noise.
          </p>

          <ul className="mt-8 space-y-3">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <li
                  key={feature.label}
                  className="flex items-center gap-3 text-sm text-white/80"
                >
                  <span className="flex size-8 items-center justify-center rounded-lg bg-primary/15 text-primary">
                    <Icon className="size-4" />
                  </span>
                  {feature.label}
                </li>
              );
            })}
          </ul>
        </div>

        <p className="relative text-xs text-white/35">
          © {new Date().getFullYear()} Callink. Built for real conversations.
        </p>
      </aside>

      {/* Sign-in panel */}
      <main className="flex min-h-dvh items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center justify-center gap-2.5 lg:hidden">
            <CallinkMark className="size-10" />
            <span className="text-xl font-bold tracking-tight">Callink</span>
          </div>

          <Card className="border-border/80 bg-surface shadow-xl shadow-black/5">
            <CardContent className="px-6 py-8 sm:px-8">
              <div className="text-center">
                <h2 className="text-2xl font-bold tracking-tight">
                  Welcome to Callink
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Your conversations, all in one place.
                  <br />
                  Sign in to continue.
                </p>
              </div>

              {authError && (
                <p className="mt-5 rounded-xl border border-destructive/20 bg-destructive/10 px-3 py-2 text-center text-xs text-destructive">
                  {authError}
                </p>
              )}

              <Button
                variant="outline"
                size="lg"
                className="mt-6 h-12 w-full cursor-pointer gap-3 rounded-xl border-border bg-background font-semibold hover:bg-muted"
                onClick={handleGoogleLogin}
                disabled={isChecking || status === "authenticated"}
              >
                <GoogleIcon />
                {isChecking ? "Checking session..." : "Continue with Google"}
              </Button>

              <div className="mt-6 flex items-center gap-3">
                <span className="h-px flex-1 bg-border" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Secure sign-in
                </span>
                <span className="h-px flex-1 bg-border" />
              </div>

              <p className="mt-5 text-center text-xs leading-relaxed text-muted-foreground">
                By continuing, you agree to our{" "}
                <a
                  href="/terms"
                  className="font-semibold text-foreground underline underline-offset-4 hover:text-primary"
                >
                  Terms of Service
                </a>{" "}
                and{" "}
                <a
                  href="/privacy"
                  className="font-semibold text-foreground underline underline-offset-4 hover:text-primary"
                >
                  Privacy Policy
                </a>
                .
              </p>
            </CardContent>
          </Card>

          <p className="mt-8 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" />
            Private by design. No noise, ever.
          </p>
        </div>
      </main>
    </div>
  );
}
