import { useActionState, useEffect, useState } from "react";
import { resetPassword } from "./token_server";
import { redirect } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import {
  Button,
  Card,
  FieldError,
  Form,
  InputGroup,
  Label,
  Spinner,
  TextField,
  toast,
} from "@heroui/react";

export const PasswordReset = ({ token }: { token: string }) => {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const toggleShowPassword = () => setShowPassword(!showPassword);
  const readyAction = resetPassword.bind(null, token);
  const [state, formAction, loading] = useActionState(readyAction, null);
  const mismatch = Boolean(state && state !== true && "field_error" in state);

  useEffect(() => {
    if (state === true) {
      toast.success("Your password has been changed! Redirecting to login!");
      return redirect("/login");
    }
    if (state && "global_error" in state) {
      toast.warning("Oh oh, This link is no longer valid! Redirecting...");
      setTimeout(() => redirect("/"), 3000);
      return;
    }
  }, [state]);

  const visibilityToggle = (
    <InputGroup.Suffix className="pe-0">
      <Button
        isIconOnly
        aria-label={showPassword ? "Hide password" : "Show password"}
        size="sm"
        variant="ghost"
        onPress={toggleShowPassword}
      >
        {showPassword ? (
          <EyeOff className="size-4" />
        ) : (
          <Eye className="size-4" />
        )}
      </Button>
    </InputGroup.Suffix>
  );

  return (
    <div className="flex min-h-[calc(100vh-5rem)] items-center justify-center p-4">
      <div className="candy-frame w-full max-w-md">
        <Card className="w-full">
          <Card.Header className="text-center">
            <Card.Title className="text-2xl text-success">
              🎅 Reset Your Secret Santa Password! 🎄
            </Card.Title>
            <Card.Description>
              Let’s secure your gift-giving mission! 🎁
            </Card.Description>
          </Card.Header>
          <Form action={formAction}>
            <Card.Content className="flex flex-col gap-4">
              <TextField name="psw" value={password} onChange={setPassword}>
                <Label>🎁 Create a New Password</Label>
                <InputGroup variant="secondary">
                  <InputGroup.Input
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your new password..."
                  />
                  {visibilityToggle}
                </InputGroup>
              </TextField>
              <TextField
                name="psw_confirm"
                value={confirmPassword}
                onChange={setConfirmPassword}
                isInvalid={mismatch}
              >
                <Label>🎄 Confirm Your Password</Label>
                <InputGroup variant="secondary">
                  <InputGroup.Input
                    type={showPassword ? "text" : "password"}
                    placeholder="Re-enter your new password..."
                  />
                  {visibilityToggle}
                </InputGroup>
                <FieldError>❌ Ho ho oh no! Passwords don’t match.</FieldError>
              </TextField>
            </Card.Content>
            <Card.Footer className="mt-4 flex flex-col gap-3">
              <Button type="submit" fullWidth isPending={loading}>
                {({ isPending }) =>
                  isPending ? (
                    <Spinner color="current" size="sm" />
                  ) : (
                    "🎅 Save Password"
                  )
                }
              </Button>
              <p className="text-sm text-muted text-center">
                Need help? Contact the elves at support! 🎅
              </p>
            </Card.Footer>
          </Form>
        </Card>
      </div>
    </div>
  );
};
