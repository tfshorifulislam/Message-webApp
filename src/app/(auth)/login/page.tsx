"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { useAuth } from "@/components/providers/AuthProvider";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { loginWithGoogle } from "@/lib/api";
import { GoogleIcon } from "@/lib/google.icon";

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
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-slate-50 px-4 py-8 sm:py-10">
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
              disabled={isChecking || status === "authenticated"}
            >
              <GoogleIcon />
              {isChecking ? "Checking session..." : "Continue with Google"}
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
