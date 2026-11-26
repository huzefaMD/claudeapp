import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

async function main() {
  const hash = await bcrypt.hash("Password123!", 10);

  const admin = await db.user.upsert({
    where: { email: "admin@huzefai.dev" },
    update: {},
    create: { email: "admin@huzefai.dev", name: "Admin", role: "ADMIN", passwordHash: hash },
  });
  const trainer = await db.user.upsert({
    where: { email: "trainer@huzefai.dev" },
    update: {},
    create: {
      email: "trainer@huzefai.dev", name: "Tara Trainer", role: "TRAINER", passwordHash: hash,
      trainerProfile: { create: { headline: "DevOps Engineer", expertise: ["AWS", "Kubernetes", "CI/CD"] } },
    },
  });
  const student = await db.user.upsert({
    where: { email: "student@huzefai.dev" },
    update: {},
    create: {
      email: "student@huzefai.dev", name: "Sam Student", role: "STUDENT", passwordHash: hash,
      studentProfile: { create: {} },
    },
  });

  // Extra users for access-control testing: not assigned to / enrolled in anything.
  await db.user.upsert({
    where: { email: "trainer2@huzefai.dev" }, update: {},
    create: { email: "trainer2@huzefai.dev", name: "Other Trainer", role: "TRAINER", passwordHash: hash, trainerProfile: { create: {} } },
  });
  await db.user.upsert({
    where: { email: "student2@huzefai.dev" }, update: {},
    create: { email: "student2@huzefai.dev", name: "Other Student", role: "STUDENT", passwordHash: hash, studentProfile: { create: {} } },
  });

  const course = await db.course.upsert({
    where: { slug: "devops-foundations" },
    update: {},
    create: {
      slug: "devops-foundations",
      title: "DevOps Foundations",
      summary: "Linux, Git, Docker and CI/CD from zero to a deployed pipeline.",
      level: "BEGINNER",
      status: "PUBLISHED",
      durationHrs: 24,
      createdById: admin.id,
      modules: {
        create: [
          {
            title: "Getting Started", position: 1,
            lessons: { create: [
              { title: "What is DevOps?", type: "VIDEO", durationMin: 12, position: 1 },
              { title: "Linux command line basics", type: "ARTICLE", durationMin: 20, position: 2 },
            ] },
          },
          {
            title: "Containers", position: 2,
            lessons: { create: [
              { title: "Docker fundamentals", type: "VIDEO", durationMin: 25, position: 1 },
              { title: "Build your first image", type: "LAB", durationMin: 40, position: 2 },
            ] },
          },
        ],
      },
      projects: {
        create: [{
          title: "Containerize and deploy a web app",
          brief: "Package a sample app with Docker and deploy it through a CI pipeline.",
          requirements: ["Dockerfile", "GitHub Actions workflow", "README with run instructions"],
          position: 1,
        }],
      },
      assignments: {
        create: [{ title: "Docker quiz write-up", instructions: "Explain image vs container in your own words.", maxScore: 20 }],
      },
    },
  });

  const lessonContent: Record<string, string> = {
    "What is DevOps?": "DevOps is a culture and set of practices that unite development and operations so software ships faster and more reliably.\n\nKey ideas: automation, continuous integration and delivery, infrastructure as code, and fast feedback.",
    "Linux command line basics": "Essential commands: ls, cd, pwd, cat, grep, chmod, ps, curl.\n\nPractice: create a directory, write a file, search it with grep, and change its permissions.",
    "Docker fundamentals": "A container packages an app with its dependencies. An image is the read-only template; a container is a running instance of it.\n\nCommon commands: docker build, docker run, docker ps, docker logs.",
    "Build your first image": "Lab: write a Dockerfile for a small web app, build it with docker build -t myapp ., then run it with docker run -p 8080:80 myapp.",
  };
  for (const [title, content] of Object.entries(lessonContent)) {
    await db.lesson.updateMany({ where: { title, module: { courseId: course.id } }, data: { content } });
  }

  await db.assignment.updateMany({ where: { courseId: course.id, dueAt: null }, data: { dueAt: new Date(Date.now() + 7 * 864e5) } });

  const batch = await db.batch.upsert({
    where: { id: "seed-batch-1" },
    update: {},
    create: { id: "seed-batch-1", courseId: course.id, name: "Batch 1 – Nov 2026", status: "RUNNING", startDate: new Date() },
  });
  await db.batchTrainer.upsert({
    where: { batchId_trainerId: { batchId: batch.id, trainerId: trainer.id } },
    update: {},
    create: { batchId: batch.id, trainerId: trainer.id },
  });
  await db.enrollment.upsert({
    where: { studentId_courseId: { studentId: student.id, courseId: course.id } },
    update: {},
    create: { studentId: student.id, courseId: course.id, batchId: batch.id },
  });

  console.log("Seeded: admin@, trainer@, student@huzefai.dev (password: Password123!)");
}

main().finally(() => db.$disconnect());
