"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dobSchema, MINIMUM_AGE } from "@/lib/age";
import { authClient } from "@/lib/auth-client";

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
    router.replace("/");
    router.refresh();
  }

  return (
    <Card className="bg-transparent shadow-none ring-0 [--card-spacing:0px]">
      <CardHeader>
        <CardTitle>
          <h1 className="font-display pb-2 text-4xl leading-[1.02] font-bold tracking-tight sm:text-5xl">
            Create your account
          </h1>
        </CardTitle>
        <CardDescription>Retently is for students aged {MINIMUM_AGE} and over.</CardDescription>
      </CardHeader>
      <form className="mt-7" onSubmit={onSubmit} noValidate>
        <CardContent className="flex flex-col gap-5">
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
        </CardContent>
        <CardFooter className="mt-6 flex flex-col gap-4 border-0 bg-transparent">
          <Button
            type="submit"
            size="lg"
            className="brand-gradient h-11 w-full text-white shadow-[0_10px_24px_-12px_#6d28d9] hover:opacity-95"
            disabled={pending}
          >
            {pending ? "Creating account…" : "Create account"}
          </Button>
          <p className="text-muted-foreground text-sm">
            Already have an account?{" "}
            <Link href="/login" className="text-primary font-semibold hover:underline">
              Sign in
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}

const STRENGTH: { label: string; color: string }[] = [
  { label: "At least 8 characters.", color: "var(--muted-foreground)" },
  { label: "Weak", color: "var(--misconception)" },
  { label: "Fair", color: "var(--fading)" },
  { label: "Good", color: "var(--steady)" },
  { label: "Strong", color: "var(--solid)" },
];

/** A four-segment strength meter (adapted from React Bits Pro `authentication-7`). A hint only. */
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
  const level = STRENGTH[score] ?? STRENGTH[0]!;
  return (
    <div className="flex flex-col gap-1.5">
      <div aria-hidden className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((step) => (
          <span
            key={step}
            className="bg-muted h-1.5 rounded-full transition-colors duration-300"
            style={step <= score ? { background: level.color } : undefined}
          />
        ))}
      </div>
      <p className="text-xs font-medium" style={{ color: level.color }} aria-live="polite">
        {score === 0 ? level.label : `${level.label} password`}
      </p>
    </div>
  );
}
