"use client";
import { useEffect, useState } from "react";
import { tokenStore } from "@/lib/api";
import { Logo } from "@/components/brand/logo";

/** Receives the sign-in token from the app domain in the URL fragment (never sent to any server), stores it, enters the workspace. */
export default function HandoffPage() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    if (!token) { setFailed(true); return; }
    tokenStore.set(token);
    history.replaceState(null, "", "/auth/handoff");
    window.location.replace("/");
  }, []);
  return (
    <div className="grid min-h-screen place-items-center px-6 text-center">
      <div><div className="mx-auto w-fit animate-pulse"><Logo /></div>
        <p className="mt-6 text-sm text-muted-foreground" role="status">{failed ? "This sign-in link is incomplete. Please sign in again." : "Opening your workspace…"}</p>
        {failed && <a className="mt-3 inline-block text-sm font-medium text-primary hover:underline" href="/login">Go to sign in</a>}</div>
    </div>
  );
}
