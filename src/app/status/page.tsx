"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import StatusFeed from "@/components/status/StatusFeed";

export default function StatusPage() {
  const router = useRouter();
  const { status, user } = useAuth();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    }
  }, [router, status]);

  if (status === "loading" || !user) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-[#0b141a] text-white">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  return <StatusFeed currentUserId={user.id} />;
}
