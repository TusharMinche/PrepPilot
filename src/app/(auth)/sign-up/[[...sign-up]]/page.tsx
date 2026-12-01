import { SignUp } from "@clerk/nextjs";

export default function Page() {
  return (
    <div className="grid min-h-svh place-items-center bg-background p-6">
      <div className="relative">
        <SignUp fallbackRedirectUrl="/dashboard" signInUrl="/sign-in" />
      </div>
    </div>
  );
}
