import { SignIn } from "@clerk/nextjs";

export default function Page() {
  return (
    <div className="grid min-h-svh place-items-center bg-background p-6">
      <div className="relative">
        <SignIn fallbackRedirectUrl="/dashboard" signUpUrl="/sign-up" />
      </div>
    </div>
  );
}
