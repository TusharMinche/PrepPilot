import { auth } from "@clerk/nextjs/server";
import { PracticeForm } from "./practice-form";

export default async function PracticePage() {
  await auth.protect();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-[32px] font-medium leading-tight tracking-[-0.01em]">Practice</h1>
        <p className="mt-1 text-[14px] text-fg-variant">
          Pick how you want to be interviewed, then fill in a few details.
        </p>
      </header>
      <PracticeForm />
    </div>
  );
}
