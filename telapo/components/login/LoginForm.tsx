"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/utils/auth-client";
import "@/app/reset/reset.css";

export const LoginForm = () => {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const form = new FormData(e.currentTarget);
    const { error } = await authClient.signIn.email({
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    setLoading(false);
    if (error) {
      setError("Wrong email or password.");
      return;
    }
    router.push("/profile");
    router.refresh();
  }

  return (
    <div className="password-reset-container">
      <div className="reset-card">
        <h2>🎅 Log In 🎄</h2>
        <form onSubmit={onSubmit}>
          <div className="form-group">
            <label htmlFor="email">📧 Email</label>
            <div className="input-container">
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
              />
            </div>
          </div>
          <div className="form-group">
            <label htmlFor="password">🔒 Password</label>
            <div className="input-container">
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </div>
          </div>
          {error && <p className="error-message">❌ {error}</p>}
          <button type="submit" className="submit-button" disabled={loading}>
            {loading ? "Logging in..." : "🎅 Log In"}
          </button>
        </form>
        <footer>
          <p>
            Forgot your password? <a href="/reset">Reset it here</a>
          </p>
        </footer>
      </div>
    </div>
  );
};
