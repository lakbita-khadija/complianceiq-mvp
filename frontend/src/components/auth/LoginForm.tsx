import { AlertCircle, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { Button, IconButton, Input } from "@/components/ui";
import { useAuth } from "@/lib/auth/useAuth";
import { classifyLoginError, LOGIN_ERROR_MESSAGES } from "@/lib/auth/errors";
import type { LoginErrorMessage } from "@/lib/auth/errors";

type FormState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success" }
  | { status: "error"; error: LoginErrorMessage };

interface FieldErrors {
  email?: string;
  password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  const trimmedEmail = email.trim();
  if (!trimmedEmail) {
    errors.email = "Work email is required.";
  } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
    errors.email = "Enter a valid email address.";
  }
  if (!password) {
    errors.password = "Password is required.";
  }
  return errors;
}

/**
 * The real authentication flow: `POST /api/v1/auth/login`, then (inside
 * `useAuth().login`) `GET /api/v1/auth/me`. This component owns only
 * the form's own state machine (idle/loading/success/error) and field
 * validation — session state, the token, and the resulting identity all
 * live in `AuthContext`, the single coherent auth layer §4 asks for.
 *
 * No navigation call on success: `AuthContext` flips to `authenticated`,
 * and `PublicOnlyRoute` (wrapping the page this form lives on) reacts by
 * redirecting to `/overview` on its own. Two places deciding "where does
 * a logged-in user go" is how they drift.
 */
export function LoginForm() {
  const { login } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formState, setFormState] = useState<FormState>({ status: "idle" });

  const isSubmitting = formState.status === "loading";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return; // belt-and-suspenders alongside the disabled button

    const errors = validate(email, password);
    setFieldErrors(errors);
    if (errors.email || errors.password) return;

    setFormState({ status: "loading" });
    try {
      await login(email.trim(), password);
      setFormState({ status: "success" });
    } catch (error) {
      setFormState({
        status: "error",
        error: LOGIN_ERROR_MESSAGES[classifyLoginError(error)],
      });
    }
  }

  function handleFieldChange(field: "email" | "password", value: string) {
    if (field === "email") setEmail(value);
    else setPassword(value);
    // Clear a field's error as soon as it's corrected, rather than
    // making the user resubmit to find out it's fixed.
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (formState.status === "error") {
      setFormState({ status: "idle" });
    }
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-page-title text-text">Sign in to ComplianceIQ</h2>
        <p className="text-body-secondary">Enter your credentials to access your workspace.</p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <Input
          label="Work email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => handleFieldChange("email", e.target.value)}
          error={fieldErrors.email}
          disabled={isSubmitting}
          autoFocus
        />

        <Input
          label="Password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          value={password}
          onChange={(e) => handleFieldChange("password", e.target.value)}
          error={fieldErrors.password}
          disabled={isSubmitting}
          rightAdornment={
            <IconButton
              icon={showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((v) => !v)}
              disabled={isSubmitting}
            />
          }
        />

        {formState.status === "error" && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-critical/30 bg-critical/5 p-3"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-critical" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <p className="text-label text-critical">{formState.error.title}</p>
              <p className="text-caption">{formState.error.description}</p>
            </div>
          </div>
        )}

        <Button type="submit" size="lg" className="w-full" isLoading={isSubmitting}>
          {isSubmitting ? "Signing in..." : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
