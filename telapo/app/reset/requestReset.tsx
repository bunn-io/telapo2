import React, { useActionState, useEffect, useState } from "react";
import { requestReset } from "./token_server";
import { redirect } from "next/navigation";
import {
  Button,
  Card,
  Form,
  Input,
  Label,
  Link,
  Spinner,
  TextField,
  toast,
} from "@heroui/react";

const PasswordResetRequest = ({ baseUrl }: { baseUrl: string }) => {
  const [message] = useState("");
  const readyAction = requestReset.bind(null, baseUrl);
  const [state, formAction, loading] = useActionState(readyAction, null);
  useEffect(() => {
    if (state !== null) {
      toast.success("Redirect link was sent!");
      setTimeout(() => {
        redirect("/login");
      }, 3000);
    }
  }, [state]);
  return (
    <div className="flex min-h-[calc(100vh-5rem)] items-center justify-center p-4">
      <div className="candy-frame w-full max-w-md">
        <Card className="w-full">
          <Card.Header className="text-center">
            <Card.Title className="text-2xl text-festive-red">
              Forgot Your Password?
            </Card.Title>
            <Card.Description>
              No worries! Just enter your email address below, and we’ll send
              you instructions to reset your password.
            </Card.Description>
          </Card.Header>
          <Form action={formAction}>
            <Card.Content>
              <TextField isRequired name="email" type="email">
                <Label className="text-festive-green">
                  Enter Your Email Address:
                </Label>
                <Input placeholder="Enter your email address" variant="secondary" />
              </TextField>
            </Card.Content>
            <Card.Footer className="mt-4 flex flex-col gap-3">
              <Button type="submit" fullWidth isPending={loading}>
                {({ isPending }) =>
                  isPending ? (
                    <Spinner color="current" size="sm" />
                  ) : (
                    "Send Reset Link"
                  )
                }
              </Button>
              {message && <p className="text-success">{message}</p>}
              <p className="text-sm text-muted text-center">
                If you don’t receive an email, check your spam folder or{" "}
                <Link href="/support">Contact Support</Link>.
              </p>
            </Card.Footer>
          </Form>
        </Card>
      </div>
    </div>
  );
};

export default PasswordResetRequest;
