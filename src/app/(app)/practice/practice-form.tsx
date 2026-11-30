"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Building2, ChevronRight, Code2, FileText, Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";

type Mode = "company" | "resume" | "dsa";
type Difficulty = "easy" | "medium" | "hard";

const MODES: { id: Mode; label: string; blurb: string; icon: typeof Building2; live: boolean }[] = [
  {
    id: "dsa",
    label: "DSA",
    blurb: "One coding problem from topics you already know.",
    icon: Code2,
    live: false,
  },
  {
    id: "resume",
    label: "Resume",
    blurb: "A voice interview about your projects and experience.",
    icon: FileText,
    live: true,
  },
  {
    id: "company",
    label: "Company",
    blurb: "Rounds and questions a company really asks, from recent interviews.",
    icon: Building2,
    live: true,
  },
];

const COMPANY_SUGGESTIONS = ["Amazon", "Google", "Microsoft", "Meta", "Flipkart", "Atlassian"];
const EXPERIENCE = ["Fresher", "0–2 years", "2–5 years", "5+ years"];
const DIFFICULTY: { id: Difficulty; label: string; hint: string }[] = [
  { id: "easy", label: "Easy", hint: "Warm-up" },
  { id: "medium", label: "Medium", hint: "Typical round" },
  { id: "hard", label: "Hard", hint: "Stretch" },
];

const inputClass =
  "h-10 w-full rounded-[8px] border border-outline-subtle bg-surface-container-low px-3 text-[14px] text-fg placeholder:text-fg-muted focus:border-outline focus:outline-none";

export function PracticeForm() {
  const router = useRouter();
  const utils = api.useUtils();
  const [mode, setMode] = useState<Mode>("resume");

  // Company
  const [company, setCompany] = useState("");
  const [companyRole, setCompanyRole] = useState("Software Engineer");
  const [experience, setExperience] = useState(EXPERIENCE[1]!);
  const [companyResume, setCompanyResume] = useState<{ fileName: string; text: string } | null>(null);
  const preps = api.prep.list.useQuery();

  // Resume
  const [resumeRole, setResumeRole] = useState("Software Engineer");
  const [resume, setResume] = useState<{ fileName: string; text: string } | null>(null);
  const [uploading, setUploading] = useState(false);

  // DSA
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  // null until the user edits it, so the saved username can prefill the field.
  const [leetcodeEdit, setLeetcode] = useState<string | null>(null);
  const me = api.interview.me.useQuery();
  const leetcode = leetcodeEdit ?? me.data?.leetcodeUsername ?? "";

  const create = api.interview.create.useMutation({
    onSuccess: async ({ id }, input) => {
      await utils.interview.invalidate();
      if (input.type === "resume") {
        router.push(`/practice/${id}`);
      } else {
        toast.success("Interview saved. The live room for this mode is coming soon.");
        router.push("/dashboard");
      }
    },
    onError: (err) => toast.error(err.data?.zodError ? "Check the highlighted fields." : err.message),
  });
  const createPrep = api.prep.create.useMutation({
    onSuccess: async ({ id }) => {
      await utils.prep.invalidate();
      router.push(`/practice/company/${id}`);
    },
    onError: (err) => toast.error(err.data?.zodError ? "Check the highlighted fields." : err.message),
  });
  const pending = create.isPending || createPrep.isPending;

  const canSubmit =
    !pending &&
    !uploading &&
    (mode === "company"
      ? company.trim() !== "" && companyRole.trim() !== ""
      : mode === "resume"
        ? resume !== null && resumeRole.trim() !== "" && !uploading
        : true);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    if (mode === "company") {
      createPrep.mutate({
        company,
        role: companyRole,
        experience,
        resume: companyResume ? { fileName: companyResume.fileName, text: companyResume.text } : undefined,
      });
    } else if (mode === "resume" && resume) {
      create.mutate({
        type: "resume",
        role: resumeRole,
        resumeFileName: resume.fileName,
        resumeText: resume.text,
      });
    } else if (mode === "dsa") {
      create.mutate({ type: "dsa", difficulty, leetcodeUsername: leetcode.trim() || undefined });
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {/* Mode picker */}
      <div role="radiogroup" aria-label="Interview type" className="grid gap-3 sm:grid-cols-3">
        {MODES.map((m) => {
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setMode(m.id)}
              className={cn(
                "rounded-[14px] border p-4 text-left [transition:border-color_var(--dur-hover)_var(--ease-out),background-color_var(--dur-hover)_var(--ease-out)]",
                active
                  ? "border-primary/60 bg-primary-container/40"
                  : "border-outline-subtle bg-surface-container hover:border-outline",
              )}
            >
              <m.icon
                className={cn("h-5 w-5", active ? "text-primary" : "text-fg-muted")}
                strokeWidth={1.75}
              />
              <p className="mt-3 flex items-center gap-2 text-[15px] font-semibold text-fg">
                {m.label}
                {!m.live ? (
                  <span className="rounded-full bg-surface-container-high px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-fg-muted">
                    Soon
                  </span>
                ) : null}
              </p>
              <p className="mt-0.5 text-[12px] text-fg-variant">{m.blurb}</p>
            </button>
          );
        })}
      </div>

      {/* Mode-specific fields */}
      <div className="space-y-4 rounded-[14px] border border-outline-subtle bg-surface-container p-5">
        {mode === "company" ? (
          <>
            {preps.data?.length ? (
              <div className="-mx-5 -mt-5 mb-1 border-b border-outline-subtle px-5 py-4">
                <p className="mb-2 text-[13px] font-medium text-fg-variant">Continue with a saved company</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {preps.data.slice(0, 6).map((p) => {
                    const done = new Set(p.interviews.filter((i) => i.status === "completed").map((i) => i.round)).size;
                    return (
                      <Link
                        key={p.id}
                        href={`/practice/company/${p.id}`}
                        className="flex items-center gap-3 rounded-[8px] border border-outline-subtle bg-surface-container-low px-3 py-2.5 hover:border-outline"
                      >
                        <Building2 className="h-4 w-4 shrink-0 text-fg-muted" strokeWidth={1.75} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14px] font-medium text-fg">{p.company}</p>
                          <p className="truncate text-[12px] text-fg-muted">
                            {p.role} · {p.experience} · {done} round{done === 1 ? "" : "s"} done
                          </p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-fg-muted" />
                      </Link>
                    );
                  })}
                </div>
                <p className="mt-3 text-[12px] text-fg-muted">Or set up a new one:</p>
              </div>
            ) : null}
            <Field label="Company" htmlFor="company">
              <input
                id="company"
                className={inputClass}
                placeholder="e.g. Amazon"
                value={company}
                maxLength={80}
                onChange={(e) => setCompany(e.target.value)}
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {COMPANY_SUGGESTIONS.map((c) => (
                  <Chip key={c} active={company === c} onClick={() => setCompany(c)}>
                    {c}
                  </Chip>
                ))}
              </div>
            </Field>
            <Field label="Role" htmlFor="company-role">
              <input
                id="company-role"
                className={inputClass}
                value={companyRole}
                maxLength={80}
                onChange={(e) => setCompanyRole(e.target.value)}
              />
            </Field>
            <Field label="Experience">
              <div className="flex flex-wrap gap-1.5">
                {EXPERIENCE.map((x) => (
                  <Chip key={x} active={experience === x} onClick={() => setExperience(x)}>
                    {x}
                  </Chip>
                ))}
              </div>
            </Field>
            <Field
              label="Resume (optional)"
              hint="With a resume, the technical round asks about your real projects."
            >
              <ResumePicker
                id="company-resume"
                value={companyResume}
                onChange={setCompanyResume}
                onUploading={setUploading}
              />
            </Field>
          </>
        ) : mode === "resume" ? (
          <>
            <Field label="Resume (PDF, up to 5 MB)">
              <ResumePicker id="resume-file" value={resume} onChange={setResume} onUploading={setUploading} />
            </Field>
            <Field label="Role you're preparing for" htmlFor="resume-role">
              <input
                id="resume-role"
                className={inputClass}
                value={resumeRole}
                maxLength={80}
                onChange={(e) => setResumeRole(e.target.value)}
              />
            </Field>
          </>
        ) : (
          <>
            <Field label="Difficulty">
              <div className="grid grid-cols-3 gap-2">
                {DIFFICULTY.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    aria-pressed={difficulty === d.id}
                    onClick={() => setDifficulty(d.id)}
                    className={cn(
                      "rounded-[8px] border px-3 py-2.5 text-left",
                      difficulty === d.id
                        ? "border-primary/60 bg-primary-container/40"
                        : "border-outline-subtle bg-surface-container-low hover:border-outline",
                    )}
                  >
                    <p className="text-[14px] font-medium text-fg">{d.label}</p>
                    <p className="text-[12px] text-fg-muted">{d.hint}</p>
                  </button>
                ))}
              </div>
            </Field>
            <Field
              label="LeetCode username (optional)"
              htmlFor="leetcode"
              hint="We read your solved list to choose a topic you already know."
            >
              <input
                id="leetcode"
                className={inputClass}
                placeholder="your-leetcode-handle"
                value={leetcode}
                maxLength={40}
                onChange={(e) => setLeetcode(e.target.value)}
              />
            </Field>
          </>
        )}
      </div>

      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={!canSubmit}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {mode === "resume" ? "Continue to interview" : mode === "company" ? "See rounds" : "Create interview"}
        </Button>
      </div>
    </form>
  );
}

type PickedResume = { fileName: string; text: string };

/** PDF picker that uploads to /api/resume and hands back the extracted text. */
function ResumePicker({
  id,
  value,
  onChange,
  onUploading,
}: {
  id: string;
  value: PickedResume | null;
  onChange: (v: PickedResume | null) => void;
  onUploading: (v: boolean) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onPickFile(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    onUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/resume", { method: "POST", body });
      const json = (await res.json()) as { text?: string; fileName?: string; error?: string };
      if (!res.ok || !json.text) throw new Error(json.error ?? "Upload failed.");
      onChange({ fileName: json.fileName ?? file.name, text: json.text });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed.");
      onChange(null);
    } finally {
      setUploading(false);
      onUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        id={id}
        onChange={(e) => onPickFile(e.target.files?.[0])}
      />
      {value ? (
        <div className="flex items-center gap-3 rounded-[8px] border border-outline-subtle bg-surface-container-low px-3 py-2.5">
          <FileText className="h-4 w-4 text-primary" strokeWidth={1.75} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] text-fg">{value.fileName}</p>
            <p className="text-[12px] text-fg-muted">{value.text.length.toLocaleString()} characters read</p>
          </div>
          <Button type="button" variant="ghost" size="icon" aria-label="Remove resume" onClick={() => onChange(null)}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      ) : (
        <label
          htmlFor={id}
          className="flex cursor-pointer flex-col items-center gap-2 rounded-[8px] border border-dashed border-outline bg-surface-container-low px-4 py-6 text-center hover:border-outline-strong"
        >
          {uploading ? (
            <Loader2 className="h-5 w-5 animate-spin text-fg-muted" />
          ) : (
            <Upload className="h-5 w-5 text-fg-muted" strokeWidth={1.75} />
          )}
          <span className="text-[14px] text-fg">{uploading ? "Reading your resume…" : "Choose a PDF"}</span>
        </label>
      )}
    </>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-fg-variant">
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1.5 text-[12px] text-fg-muted">{hint}</p> : null}
    </div>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-[12px] font-medium",
        active
          ? "border-primary/60 bg-primary-container/50 text-on-primary-container"
          : "border-outline-subtle text-fg-variant hover:border-outline hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}
