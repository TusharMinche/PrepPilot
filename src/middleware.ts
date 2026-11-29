import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Public routes: landing page + Clerk auth flows + tRPC (which checks auth
// per procedure).
const isPublicRoute = createRouteMatcher([
  "/",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/trpc(.*)", // tRPC handles auth internally per procedure
]);

export default clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and static files
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
    // Clerk v6's JS proxy fallback when `clerk.<domain>` can't resolve
    // (e.g. production keys on *.vercel.app without a custom domain). The
    // matcher above excludes paths ending in `.js`, which blocks the proxy;
    // this line re-includes everything under /__clerk/* so clerkMiddleware
    // can serve clerk.browser.js from the app origin.
    "/__clerk(.*)",
  ],
};
