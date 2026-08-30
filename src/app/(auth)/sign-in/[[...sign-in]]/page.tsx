import { SignIn } from "@clerk/nextjs";

export default function Page() {
  return (
    <div className="grid min-h-svh place-items-center bg-surface p-6">
      <div
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          background:
            "radial-gradient(600px 300px at 50% 30%, rgba(124,92,255,0.30), transparent 60%)",
        }}
      />
      <div className="relative">
        <SignIn fallbackRedirectUrl="/dashboard" signUpUrl="/sign-up" />
      </div>
    </div>
  );
}
