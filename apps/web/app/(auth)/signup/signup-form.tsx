"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dobSchema, MINIMUM_AGE } from "@/lib/age";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { AuthLink, nextAfterAuth } from "../auth-link";

export function SignupForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [password, setPassword] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const dobInput = String(form.get("dob") ?? "");

    // Early message only. The server runs the same check and is the one that counts.
    const dob = dobSchema.safeParse(dobInput);
    if (!dob.success) {
      setError(dob.error.issues[0]?.message ?? "Enter a valid date of birth");
      return;
    }

    setPending(true);
    setError(null);
    const { error } = await authClient.signUp.email({
      name: String(form.get("name") ?? "").trim(),
      email: String(form.get("email") ?? "").trim(),
      password: String(form.get("password") ?? ""),
      dob: dob.data,
    });
    if (error) {
      setError(error.message ?? "Couldn't create your account. Try again.");
      setPending(false);
      return;
    }
    router.replace(nextAfterAuth());
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold">Create your account</h1>
        <p className="text-muted-foreground text-sm">
          Retently is for students aged {MINIMUM_AGE} and over.
        </p>
      </div>
      <form className="flex flex-col gap-5" onSubmit={onSubmit} noValidate>
        <div className="flex flex-col gap-2">
          <Label htmlFor="name">Name</Label>
          <Input id="name" name="name" autoComplete="name" required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <PasswordStrength password={password} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="dob">Date of birth</Label>
          <Input id="dob" name="dob" type="date" autoComplete="bday" required />
        </div>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <Button type="submit" size="lg" className="mt-1 w-full" disabled={pending}>
          {pending ? "Creating account…" : "Create account"}
        </Button>
      </form>
      <p className="text-muted-foreground text-sm">
        Already have an account? <AuthLink page="/login">Sign in</AuthLink>
      </p>
    </div>
  );
}

const STRENGTH = ["At least 8 characters.", "Weak", "Fair", "Good", "Strong"];

/** How hard the password is to guess, in four steps. A hint only: the server asks for 8 characters. */
function PasswordStrength({ password }: { password: string }) {
  const score =
    password.length === 0
      ? 0
      : Math.min(
          4,
          Math.max(
            1,
            (password.length >= 8 ? 1 : 0) +
              (password.length >= 12 ? 1 : 0) +
              (/[A-Z]/.test(password) && /[a-z]/.test(password) ? 1 : 0) +
              (/\d/.test(password) ? 1 : 0) +
              (/[^A-Za-z0-9]/.test(password) ? 1 : 0) -
              (password.length < 8 ? 1 : 0),
          ),
        );
  return (
    <div className="flex flex-col gap-1.5">
      <div aria-hidden className="grid grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className={cn(
              "h-1 rounded-full transition-colors",
              step <= score ? "bg-foreground/80" : "bg-foreground/10",
            )}
          />
        ))}
      </div>
      <p className="text-muted-foreground text-[0.8125rem]" aria-live="polite">
        {score === 0 ? STRENGTH[0] : `${STRENGTH[score]} password`}
      </p>
    </div>
  );
}
