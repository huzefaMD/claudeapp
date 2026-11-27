"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";
import { emailUsers } from "@/lib/notify";
import { mimeFor, safeFileName, storage, validateFiles } from "@/lib/storage";
import { allowedFrom, targetOf } from "@/lib/workflow";

export type FormState =
  | { error?: string; ok?: boolean; values?: { repoUrl: string; demoUrl: string; notes: string } }
  | undefined;

async function requireEnrolledProject(projectId: string) {
  const user = await requireRole("STUDENT");
  const project = await db.project.findUnique({
    where: { id: projectId },
    include: { course: { select: { slug: true } } },
  });
  if (!project) return null;
  const enrollment = await db.enrollment.findUnique({
    where: { studentId_courseId: { studentId: user.id, courseId: project.courseId } },
  });
  if (!enrollment || enrollment.status === "DROPPED") return null;
  return { user, project, enrollment };
}

function refresh(slug: string, projectId: string) {
  revalidatePath(`/dashboard/courses/${slug}/projects/${projectId}`);
  revalidatePath("/dashboard", "layout");
}

export async function startProject(projectId: string): Promise<void> {
  const ctx = await requireEnrolledProject(projectId);
  if (!ctx) return;
  const { user, project } = ctx;

  const existing = await db.studentProject.findUnique({
    where: { studentId_projectId: { studentId: user.id, projectId } },
  });
  if (!existing) {
    await db.studentProject
      .create({ data: { studentId: user.id, projectId, status: targetOf("start"), startedAt: new Date() } })
      .catch(() => undefined); // double-click race: unique constraint already created it
  } else {
    await db.studentProject.updateMany({
      where: { id: existing.id, status: { in: allowedFrom("start") } },
      data: { status: targetOf("start"), startedAt: new Date() },
    });
  }
  refresh(project.course.slug, projectId);
}

const urlField = z.preprocess(
  (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().max(500).url("Enter a valid URL")
    .refine((u) => /^https?:\/\//i.test(u), "URL must start with http:// or https://").optional(),
);
const submitSchema = z.object({
  projectId: z.string().min(1),
  repoUrl: urlField,
  demoUrl: urlField,
  notes: z.string().trim().max(5000).optional(),
});

export async function submitProject(_prev: FormState, formData: FormData): Promise<FormState> {
  // React resets the form after an action; echo text fields back so errors don't wipe them.
  const values = {
    repoUrl: String(formData.get("repoUrl") ?? ""),
    demoUrl: String(formData.get("demoUrl") ?? ""),
    notes: String(formData.get("notes") ?? ""),
  };
  const fail = (error: string): FormState => ({ error, values });
  const parsed = submitSchema.safeParse({
    projectId: formData.get("projectId"),
    repoUrl: formData.get("repoUrl"),
    demoUrl: formData.get("demoUrl"),
    notes: formData.get("notes") ?? undefined,
  });
  if (!parsed.success) return fail(parsed.error.issues[0].message);
  const { projectId, repoUrl, demoUrl, notes } = parsed.data;

  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const fileError = validateFiles(files);
  if (fileError) return fail(fileError);
  if (!repoUrl && !demoUrl && files.length === 0) {
    return fail("Provide a repository link, a demo link, or attach at least one file.");
  }

  const ctx = await requireEnrolledProject(projectId);
  if (!ctx) return fail("You are not enrolled in this project's course.");
  const { user, project, enrollment } = ctx;

  const sp = await db.studentProject.findUnique({
    where: { studentId_projectId: { studentId: user.id, projectId } },
  });
  if (!sp || !allowedFrom("submit").includes(sp.status)) {
    return fail("This project can't be submitted right now.");
  }

  const stored: { fileName: string; storageKey: string; mimeType: string; sizeBytes: number }[] = [];
  for (const f of files) {
    stored.push({
      fileName: safeFileName(f.name),
      storageKey: await storage.put(Buffer.from(await f.arrayBuffer())),
      mimeType: mimeFor(f.name),
      sizeBytes: f.size,
    });
  }

  const notifyIds: string[] = [];
  let submittedVersion = 0;
  try {
    await db.$transaction(async (tx) => {
      // Atomic guard: only one concurrent submit can move the status.
      const moved = await tx.studentProject.updateMany({
        where: { id: sp.id, status: { in: allowedFrom("submit") } },
        data: { status: targetOf("submit") },
      });
      if (moved.count !== 1) throw new Error("STATE");
      const last = await tx.submission.aggregate({ where: { studentProjectId: sp.id }, _max: { version: true } });
      const version = (last._max.version ?? 0) + 1;
      submittedVersion = version;
      await tx.submission.create({
        data: { studentProjectId: sp.id, version, repoUrl, demoUrl, notes, files: { create: stored } },
      });
      if (enrollment.batchId) {
        const trainers = await tx.batchTrainer.findMany({ where: { batchId: enrollment.batchId } });
        notifyIds.push(...trainers.map((t) => t.trainerId));
        await tx.notification.createMany({
          data: trainers.map((t) => ({
            userId: t.trainerId,
            type: "SUBMISSION" as const,
            message: `${user.name} submitted "${project.title}" (v${version})`,
            link: `/trainer/reviews/${sp.id}`,
          })),
        });
      }
    });
  } catch (e) {
    if (e instanceof Error && e.message === "STATE") return fail("This project can't be submitted right now.");
    throw e;
  }
  void emailUsers(notifyIds, `${user.name} submitted "${project.title}"`, `${user.name} submitted "${project.title}" (version ${submittedVersion}) and it's waiting for your review.`, `/trainer/reviews/${sp.id}`);
  refresh(project.course.slug, projectId);
  return { ok: true };
}
