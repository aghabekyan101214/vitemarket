import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, unwrap } from "@/api/client";
import { writeSession } from "@/auth/token";
import { Button, ErrorBanner, Field, Input } from "@/components/ui";

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useMutation({
    mutationFn: () => unwrap(api.POST("/admin/v1/auth/login", { body: { email, password } })),
    onSuccess: (token) => writeSession({ token: token.access_token, expiresAt: Date.parse(token.expires_at) }),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate();
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-indigo-600 text-xl font-bold text-white">M</div>
          <h1 className="text-xl font-semibold text-slate-900">Showcase Admin</h1>
          <p className="mt-1 text-sm text-slate-500">Websites, domains and products in one place.</p>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <Field label="Email">
            <Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </Field>
          <Field label="Password">
            <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <ErrorBanner error={login.error} />
          <Button type="submit" variant="primary" className="w-full" busy={login.isPending}>
            Sign in
          </Button>
        </form>
      </div>
    </main>
  );
}
