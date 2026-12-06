"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Laptop, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { DeviceSummaryDto } from "@/lib/api/e2ee.api";
import type { E2eeManager } from "@/lib/e2ee/e2eeManager";

type SecurityDevicesModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  e2ee: E2eeManager | null;
  peerUser?: { id: string; name: string; username: string } | null;
};

export default function SecurityDevicesModal({
  open,
  onOpenChange,
  e2ee,
  peerUser = null,
}: SecurityDevicesModalProps) {
  const [devices, setDevices] = useState<DeviceSummaryDto[]>([]);
  const [safetyNumber, setSafetyNumber] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [loading, setLoading] = useState(false);
  const [revokingId, setRevokingId] = useState<number | null>(null);

  useEffect(() => {
    if (!open || !e2ee) return;
    let active = true;
    setLoading(true);
    void Promise.all([
      e2ee.listDevices().catch(() => [] as DeviceSummaryDto[]),
      peerUser
        ? e2ee.computeSafetyNumberForUser(peerUser.id).catch(() => null)
        : Promise.resolve(null),
      peerUser
        ? e2ee.getStore().getVerifiedFingerprint(peerUser.id).catch(() => undefined)
        : Promise.resolve(undefined),
    ])
      .then(([devs, fp, savedFp]) => {
        if (!active) return;
        setDevices(devs);
        setSafetyNumber(fp);
        setVerified(Boolean(fp && savedFp && fp === savedFp));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, e2ee, peerUser]);

  const myDeviceId = e2ee?.getCurrentDeviceId();
  const formattedSafetyNumber = safetyNumber
    ? safetyNumber.match(/.{1,5}/g)?.join(" ") ?? safetyNumber
    : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lock className="size-4 text-emerald-500" />
            End-to-End Encryption & Devices
          </DialogTitle>
          <DialogDescription>
            Messages, media, and group calls are encrypted on your device using
            the Signal Protocol (X3DH + Double Ratchet).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {peerUser && (
            <section className="rounded-xl border border-border bg-surface-muted/40 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <ShieldCheck className="size-3.5 text-emerald-500" />
                  Safety Number with {peerUser.name}
                </h4>
                {verified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="size-3.5" />
                    Verified
                  </span>
                )}
              </div>
              {formattedSafetyNumber ? (
                <>
                  <p className="mt-2 rounded-lg bg-background px-3 py-2 font-mono text-xs leading-relaxed tracking-wider text-foreground">
                    {formattedSafetyNumber}
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">
                      Compare this 60-digit number with {peerUser.name}.
                    </span>
                    {!verified && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 cursor-pointer rounded-full px-3 text-xs"
                        onClick={async () => {
                          if (!e2ee || !safetyNumber) return;
                          await e2ee
                            .getStore()
                            .setVerifiedFingerprint(peerUser.id, safetyNumber);
                          setVerified(true);
                        }}
                      >
                        Mark Verified
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">
                  Safety number will appear once {peerUser.name} registers an
                  E2EE device.
                </p>
              )}
            </section>
          )}

          <section className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Your Encryption Devices
            </h4>
            {loading ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                Loading devices...
              </p>
            ) : devices.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                No devices registered yet.
              </p>
            ) : (
              <div className="custom-scrollbar max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {devices.map((dev) => {
                  const isCurrent = dev.deviceId === myDeviceId;
                  return (
                    <div
                      key={dev.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Laptop className="size-4 shrink-0 text-muted-foreground" />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold">
                            {dev.deviceName}
                            {isCurrent ? " (This device)" : ""}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            ID #{dev.deviceId} ·{" "}
                            {dev.isRevoked
                              ? "Revoked"
                              : `${dev.availablePreKeys} prekeys`}
                          </p>
                        </div>
                      </div>
                      {!dev.isRevoked && !isCurrent && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          disabled={revokingId === dev.deviceId}
                          onClick={async () => {
                            if (!e2ee) return;
                            setRevokingId(dev.deviceId);
                            try {
                              await e2ee.revokeDeviceById(dev.deviceId);
                              setDevices((prev) =>
                                prev.map((d) =>
                                  d.deviceId === dev.deviceId
                                    ? { ...d, isRevoked: true }
                                    : d
                                )
                              );
                            } finally {
                              setRevokingId(null);
                            }
                          }}
                          className="cursor-pointer text-muted-foreground hover:text-destructive"
                          title="Revoke device"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
