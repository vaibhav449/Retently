import type { Metadata } from "next";
import { Suspense } from "react";
import { RedirectIfSignedIn } from "../redirect-if-signed-in";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Retently" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <LoginForm />
      <Suspense>
        <RedirectIfSignedIn searchParams={searchParams} />
      </Suspense>
    </>
  );
}
