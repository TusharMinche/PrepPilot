/**
 * POST /api/resume — multipart `file` (PDF, ≤ 5 MB) → { text, fileName }.
 *
 * Only extracts text; nothing is stored here. The Practice form sends the
 * text on to `interview.create`. Scanned (image-only) PDFs have no text
 * layer and come back as a 422 so the form can say so.
 */
import { auth } from "@clerk/nextjs/server";
import { extractText, getDocumentProxy } from "unpdf";
import { MAX_RESUME_CHARS } from "@/server/routers/interview";

const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Sign in first." }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "Attach a PDF file." }, { status: 400 });
  }
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    return Response.json({ error: "Only PDF resumes are supported." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "PDF must be 5 MB or smaller." }, { status: 413 });
  }

  try {
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: true });
    const clean = text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    if (clean.length < 50) {
      return Response.json(
        { error: "Couldn't read text from this PDF. Is it a scanned image?" },
        { status: 422 },
      );
    }
    return Response.json({ text: clean.slice(0, MAX_RESUME_CHARS), fileName: file.name });
  } catch {
    return Response.json({ error: "Couldn't open this PDF." }, { status: 422 });
  }
}
