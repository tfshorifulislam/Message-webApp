"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getCurrentAuthUser, loginWithGoogle } from "@/lib/api";
import { GoogleIcon } from "@/lib/google.icon";

export default function LoginPage() {
  const router = useRouter();
  const [authError, setAuthError] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    return params.get("error") === "oauth_denied"
      ? "Google sign-in was cancelled. Please try again."
      : null;
  });
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getCurrentAuthUser()
      .then(() => {
        if (!cancelled) {
          router.replace("/");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCheckingAuth(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  const handleGoogleLogin = () => {
    setAuthError(null);
    loginWithGoogle();
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10">
      <div className="relative w-full max-w-md">
        <Card className="border-slate-200/80 shadow-xl shadow-slate-200/50">
          <CardHeader className="space-y-3 pb-6 pt-8 text-center">
            <CardTitle className="text-2xl font-bold tracking-tight">
              Welcome to Callink
            </CardTitle>
            <CardDescription className="text-sm leading-relaxed">
              Your conversations, all in one place.
              <br />
              Sign in to continue.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-6 pb-8">
            {authError && (
              <p className="rounded-lg border border-destructive/20 bg-destructive/10 px-3 py-2 text-center text-xs text-destructive">
                {authError}
              </p>
            )}

            <Button
              variant="outline"
              size="lg"
              className="h-12 w-full cursor-pointer gap-3 border-slate-300 font-medium hover:bg-slate-50"
              onClick={handleGoogleLogin}
              disabled={checkingAuth}
            >
              <GoogleIcon />
              {checkingAuth ? "Checking session..." : "Continue with Google"}
            </Button>

            <p className="text-center text-xs leading-relaxed text-muted-foreground">
              By continuing, you agree to our{" "}
              <a
                href="/terms"
                className="font-medium text-slate-900 underline underline-offset-4"
              >
                Terms of Service
              </a>{" "}
              and{" "}
              <a
                href="/privacy"
                className="font-medium text-slate-900 underline underline-offset-4"
              >
                Privacy Policy
              </a>
              .
            </p>
          </CardContent>
        </Card>

        <p className="mt-8 text-center text-xs text-slate-400">
          Simple. Private. Connected.
        </p>
      </div>
    </main>
  );
}
