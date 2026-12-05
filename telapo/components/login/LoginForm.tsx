"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import NextLink from "next/link";
import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Label,
  TextField,
} from "@heroui/react";
import { linkVariants } from "@heroui/styles";
import { authClient } from "@/utils/auth-client";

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
    <div className="flex min-h-[calc(100vh-5rem)] items-center justify-center p-4">
      <div className="candy-frame w-full max-w-md">
        <Card className="w-full">
          <Card.Header className="text-center">
            <Card.Title className="text-2xl text-success">🎅 Log In 🎄</Card.Title>
          </Card.Header>
          <Form onSubmit={onSubmit}>
            <Card.Content className="flex flex-col gap-4">
              <TextField
                isRequired
                name="email"
                type="email"
                autoComplete="email"
              >
                <Label>📧 Email</Label>
                <Input placeholder="you@example.com" variant="secondary" />
              </TextField>
              <TextField
                isRequired
                name="password"
                type="password"
                autoComplete="current-password"
              >
                <Label>🔒 Password</Label>
                <Input variant="secondary" />
              </TextField>
              {error && (
                <Alert status="danger">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Title>{error}</Alert.Title>
                  </Alert.Content>
                </Alert>
              )}
            </Card.Content>
            <Card.Footer className="mt-4 flex flex-col gap-3">
              <Button type="submit" fullWidth isPending={loading}>
                {loading ? "Logging in..." : "🎅 Log In"}
              </Button>
              <p className="text-sm text-muted">
                Forgot your password?{" "}
                <NextLink href="/reset" className={linkVariants().base()}>
                  Reset it here
                </NextLink>
              </p>
            </Card.Footer>
          </Form>
        </Card>
      </div>
    </div>
  );
};
