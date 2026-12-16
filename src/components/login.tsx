"use client";
import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { ArrowRight, LockKeyhole, ShieldCheck } from "lucide-react";
export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
        redirectTo: "/",
      });
      if (result?.error)
        setError(
          "Unable to sign in. Check your credentials or try again later.",
        );
      else {
        router.replace("/");
        router.refresh();
      }
    } catch {
      setError(
        "Unable to reach the server. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <section className="login-identity">
        <img src="/branding/mcc-white.png" alt="Manila Central Church" />
        <div className="login-copy">
          <div className="line-mark" />
          <h1>
            Retreat operations
            <br />
            workspace
          </h1>
          <p>
            Registration, accommodation and event-day coordination for the
            Manila Central Church Registration Team.
          </p>
        </div>
        <span>PLWM · Manila Central Church</span>
      </section>
      <section className="login-form-wrap">
        <form onSubmit={submit} className="login-form">
          <div className="login-icon">
            <LockKeyhole size={23} />
          </div>
          <h2>Staff sign in</h2>
          <p>Use your assigned REG account to open your workspace.</p>
          <label>
            Email address
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your staff email"
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && (
            <div role="alert" className="error-box">
              {error}
            </div>
          )}
          <button className="primary wide" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
            <ArrowRight size={17} />
          </button>
          <div className="login-note">
            <ShieldCheck size={16} /> Authorized staff access
          </div>
        </form>
      </section>
    </main>
  );
}
