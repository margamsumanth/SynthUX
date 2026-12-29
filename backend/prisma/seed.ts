import { PrismaClient } from "@prisma/client";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const prisma = new PrismaClient();

async function main() {
  const user = await prisma.user.upsert({
    where: { email: "mentor@synthux.dev" },
    update: {},
    create: {
      email: "mentor@synthux.dev",
      fullName: "Sumanth Developer",
      role: "developer",
    },
  });

  const existingProject = await prisma.project.findFirst({
    where: { userId: user.id, name: "Example Sandbox Site" },
  });

  const project =
    existingProject ??
    (await prisma.project.create({
      data: {
        userId: user.id,
        name: "Example Sandbox Site",
        baseUrl: "https://example.com",
        githubRepo: "example-org/example-site",
      },
    }));

  const existingMission = await prisma.mission.findFirst({
    where: { projectId: project.id, targetUrl: "https://example.com" },
  });

  if (!existingMission) {
    const mission = await prisma.mission.create({
      data: {
        projectId: project.id,
        targetUrl: "https://example.com",
        status: "completed",
        startedAt: new Date(Date.now() - 45_000),
        completedAt: new Date(),
        agents: {
          create: [
            {
              persona: "first_time_visitor",
              personaLabel: "First-Time Visitor",
              status: "completed",
              currentUrl: "https://example.com",
              stepCount: 2,
            },
            {
              persona: "accessibility_user",
              personaLabel: "Accessibility User",
              status: "completed",
              currentUrl: "https://example.com",
              stepCount: 2,
            },
          ],
        },
        testResult: {
          create: {
            totalSteps: 4,
            totalDefects: 1,
            uxScore: 86,
            summary:
              "Seeded sample mission verifying layout clarity and accessibility checks.",
          },
        },
      },
      include: { agents: true },
    });

    const a11yAgent = mission.agents.find(
      (a) => a.persona === "accessibility_user",
    );

    if (a11yAgent) {
      await prisma.defect.create({
        data: {
          missionId: mission.id,
          agentId: a11yAgent.id,
          title: "Missing descriptive aria-label on external link",
          description:
            "Seeded sample defect: link text 'More information...' lacks destination context for screen readers.",
          severity: "medium",
          category: "accessibility",
          pageUrl: "https://example.com",
        },
      });
    }
  }

  console.log("SynthUX seed complete.");
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
