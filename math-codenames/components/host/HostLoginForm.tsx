"use client";

import { useState, type FormEvent } from "react";
import { ShieldCheck, Lock } from "lucide-react";

interface HostLoginFormProps {
  onSuccess: (host: {
    userId: string;
    email: string;
    displayName: string;
  }) => void;
}

export default function HostLoginForm({ onSuccess }: HostLoginFormProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/host/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const payload = (await res.json()) as {
        host?: { userId: string; email: string; displayName: string };
        error?: string;
      };

      if (!res.ok || !payload.host) {
        setError(payload.error ?? "Authentication failed.");
        return;
      }

      onSuccess(payload.host);
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex-1 flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl bg-slate-900/95 border border-indigo-500/40 p-6 sm:p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <ShieldCheck className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="font-display font-bold text-xl text-white leading-tight">
              Host Console Login
            </h1>
            <p className="text-xs font-mono-code text-sky-300">
              Math Codenames • NMD 2026
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="host-email"
              className="block text-[11px] font-mono-code uppercase text-slate-300 mb-1.5"
            >
              Host Email
            </label>
            <input
              id="host-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="host@example.com"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label
              htmlFor="host-password"
              className="block text-[11px] font-mono-code uppercase text-slate-300 mb-1.5"
            >
              Password
            </label>
            <input
              id="host-password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter host password"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs font-medium"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-sky-600 hover:from-indigo-500 hover:to-sky-500 disabled:opacity-60 text-white font-display font-bold text-sm shadow-lg transition cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            {submitting ? "Verifying..." : "Sign In as Host"}
          </button>
        </form>

        <p className="mt-5 text-[11px] text-slate-400 text-center">
          Authorized event hosts only. Sessions are verified server-side using
          protected cookies.
        </p>
      </div>
    </main>
  );
}