import type { Metadata } from "next";
import { Suspense } from "react";
import { RedirectIfSignedIn } from "../redirect-if-signed-in";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = { title: "Create account · Retently" };

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <>
      <SignupForm />
      <Suspense>
        <RedirectIfSignedIn searchParams={searchParams} />
      </Suspense>
    </>
  );
}
