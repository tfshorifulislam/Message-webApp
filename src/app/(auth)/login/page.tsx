"use client";

import { MessageCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { GoogleIcon } from "@/lib/google.icon";

export default function LoginPage() {
  const handleGoogleLogin = () => {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL;

    if (!apiUrl) {
      console.error("NEXT_PUBLIC_API_URL is not configured");
      return;
    }

    window.location.href = `${apiUrl}/api/auth/google`;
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
            <Button
              variant="outline"
              size="lg"
              className="h-12 w-full gap-3 border-slate-300 font-medium hover:bg-slate-50 cursor-pointer"
              onClick={handleGoogleLogin}
            >
              <GoogleIcon />
              Continue with Google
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
