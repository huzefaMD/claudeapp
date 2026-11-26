"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, slugify, str, type ActionResult } from "@/lib/admin";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/guards";

const createSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters.").max(120),
  summary: z.string().trim().min(10, "Summary must be at least 10 characters.").max(300),
  level: z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]),
});

export async function createCourse(fd: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const p = createSchema.safeParse({ title: str(fd, "title"), summary: str(fd, "summary"), level: str(fd, "level") });
  if (!p.success) return { error: p.error.issues[0].message };

  const base = slugify(p.data.title);
  let slug = base;
  for (let i = 2; await db.course.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;

  const course = await db.course.create({ data: { ...p.data, slug, createdById: admin.id } });
  await audit(admin.id, "course.create", "Course", course.id, { title: course.title });
  revalidatePath("/admin", "layout");
  redirect(`/admin/courses/${course.id}`);
}

export async function deleteCourse(courseId: string, _fd?: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  const course = await db.course.findUnique({
    where: { id: courseId },
    include: { _count: { select: { enrollments: true, batches: true, certificates: true } } },
  });
  if (!course) return { error: "Course not found." };
  const c = course._count;
  if (c.enrollments + c.batches + c.certificates > 0) {
    return { error: "This course has batches, enrollments or certificates. Archive it instead of deleting." };
  }
  await db.course.delete({ where: { id: courseId } });
  await audit(admin.id, "course.delete", "Course", courseId, { title: course.title });
  revalidatePath("/admin", "layout");
  redirect("/admin/courses");
}
