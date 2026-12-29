import { Octokit } from "@octokit/rest";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { isValidUuid } from "./mission.service.js";
import { AppError } from "../utils/errors.js";

let octokitClient: Octokit | null = null;

function getOctokit(): Octokit {
  if (!octokitClient) {
    octokitClient = new Octokit({
      auth: env.GITHUB_TOKEN,
    });
  }
  return octokitClient;
}

function getRepoSlug(): string {
  if (env.GITHUB_OWNER && env.GITHUB_REPO) {
    return `${env.GITHUB_OWNER}/${env.GITHUB_REPO}`;
  }
  return "example-org/synthux-demo-site";
}

export interface SourceMappingResult {
  candidateFiles: string[];
  method: "github-tree-heuristic" | "route-keyword-heuristic";
  disclaimer: string;
}

/**
 * Practical source-code mapping:
 * Visual defects observed in a rendered browser DOM cannot be mapped 100%
 * reliably to an exact React component without build-time source maps.
 * Instead, we rank likely source files using the page URL pathname and defect keywords.
 */
async function findCandidateSourceFiles(params: {
  pageUrl: string;
  title: string;
  category: string;
}): Promise<SourceMappingResult> {
  const disclaimer =
    "Heuristic match based on URL path and defect keywords; verify the exact React component during PR review.";

  let pathSegments: string[] = [];
  try {
    const parsed = new URL(params.pageUrl);
    pathSegments = parsed.pathname
      .split("/")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
  } catch {
    pathSegments = [];
  }

  const keywords = `${params.title} ${params.category}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  if (env.GITHUB_MODE === "github" && env.GITHUB_OWNER && env.GITHUB_REPO) {
    try {
      const octokit = getOctokit();
      const refRes = await octokit.git.getRef({
        owner: env.GITHUB_OWNER,
        repo: env.GITHUB_REPO,
        ref: `heads/${env.GITHUB_BASE_BRANCH}`,
      });

      const treeRes = await octokit.git.getTree({
        owner: env.GITHUB_OWNER,
        repo: env.GITHUB_REPO,
        tree_sha: refRes.data.object.sha,
        recursive: "1",
      });

      const codeFiles = treeRes.data.tree
        .map((item) => item.path)
        .filter((p): p is string => Boolean(p))
        .filter((p) => /\.(tsx|jsx|ts|js|css|scss)$/i.test(p));

      const scored = codeFiles
        .map((filePath) => {
          const lower = filePath.toLowerCase();
          let score = 0;
          if (pathSegments.length === 0 && /\/?(page|index)\.(tsx|jsx)$/.test(lower)) {
            score += 3;
          }
          for (const seg of pathSegments) {
            if (lower.includes(seg)) score += 4;
          }
          for (const kw of keywords) {
            if (lower.includes(kw)) score += 2;
          }
          return { filePath, score };
        })
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .map((item) => item.filePath);

      return {
        candidateFiles:
          scored.length > 0 ? scored : codeFiles.slice(0, 3),
        method: "github-tree-heuristic",
        disclaimer,
      };
    } catch (error) {
      console.warn("GitHub tree scan failed, falling back to heuristic:", error);
    }
  }

  const routeHint =
    pathSegments.length > 0
      ? `app/${pathSegments.join("/")}/page.tsx`
      : "app/page.tsx";

  const candidateFiles = [routeHint];
  if (params.category === "accessibility" || /link|button|contrast/i.test(params.title)) {
    candidateFiles.push("components/Navbar.tsx", "app/globals.css");
  }

  return {
    candidateFiles,
    method: "route-keyword-heuristic",
    disclaimer,
  };
}

function buildProposedPatchSnippet(defect: {
  title: string;
  category: string;
  description: string;
}): string {
  if (/alt/i.test(defect.title)) {
    return [
      "```tsx",
      "// Suggested accessibility fix: add descriptive alt text",
      '<img src={imageUrl} alt="Descriptive summary of image content" />',
      "```",
    ].join("\n");
  }

  if (/link|label|accessible/i.test(defect.title)) {
    return [
      "```tsx",
      "// Suggested accessibility fix: provide descriptive link/button aria-label",
      '<a href={targetHref} aria-label="Read full documentation on destination page">',
      "  More information",
      "</a>",
      "```",
    ].join("\n");
  }

  if (/overflow/i.test(defect.title)) {
    return [
      "```css",
      "/* Suggested responsive fix: prevent horizontal overflow on mobile viewports */",
      ".container {",
      "  max-width: 100%;",
      "  overflow-x: hidden;",
      "}",
      "```",
    ].join("\n");
  }

  return [
    "```text",
    `Review layout/component styling for: ${defect.description}`,
    "```",
  ].join("\n");
}

export async function createGitHubIssueForDefect(defectId: string) {
  if (!isValidUuid(defectId)) {
    throw new AppError(`Invalid defect ID "${defectId}"`, 400, "INVALID_PARAM");
  }

  const defect = await prisma.defect.findUnique({
    where: { id: defectId },
    include: { agent: true, githubIssue: true },
  });

  if (!defect) {
    throw new AppError(`Defect "${defectId}" not found`, 404, "DEFECT_NOT_FOUND");
  }

  if (defect.githubIssue) {
    return {
      mode: env.GITHUB_MODE,
      githubIssue: defect.githubIssue,
      alreadyExisted: true,
    };
  }

  const repoFullName = getRepoSlug();
  const personaLabel = defect.agent?.personaLabel ?? "SynthUX Agent";

  const issueBody = [
    `## SynthUX Automated Defect Report`,
    `- **Severity:** \`${defect.severity}\``,
    `- **Category:** \`${defect.category}\``,
    `- **Detected By:** ${personaLabel}`,
    `- **Page URL:** ${defect.pageUrl}`,
    "",
    `### Description`,
    defect.description,
  ].join("\n");

  let issueNumber: number;
  let issueUrl: string;

  if (env.GITHUB_MODE === "github" && env.GITHUB_OWNER && env.GITHUB_REPO) {
    const octokit = getOctokit();
    const created = await octokit.issues.create({
      owner: env.GITHUB_OWNER,
      repo: env.GITHUB_REPO,
      title: `[SynthUX][${defect.severity.toUpperCase()}] ${defect.title}`,
      body: issueBody,
      labels: ["synthux", defect.category, `severity:${defect.severity}`],
    });
    issueNumber = created.data.number;
    issueUrl = created.data.html_url;
  } else {
    issueNumber = Math.floor(100 + (Date.now() % 900));
    issueUrl = `https://github.com/${repoFullName}/issues/${issueNumber}`;
  }

  const saved = await prisma.githubIssue.create({
    data: {
      defectId: defect.id,
      repoFullName,
      issueNumber,
      issueUrl,
      syncStatus: "open",
    },
  });

  return {
    mode: env.GITHUB_MODE,
    githubIssue: saved,
    alreadyExisted: false,
  };
}

export async function proposeSelfHealingPRForDefect(defectId: string) {
  if (!isValidUuid(defectId)) {
    throw new AppError(`Invalid defect ID "${defectId}"`, 400, "INVALID_PARAM");
  }

  const issueResult = await createGitHubIssueForDefect(defectId);
  const existingIssue = issueResult.githubIssue;

  const defect = await prisma.defect.findUniqueOrThrow({
    where: { id: defectId },
    include: { agent: true },
  });

  const sourceMapping = await findCandidateSourceFiles({
    pageUrl: defect.pageUrl,
    title: defect.title,
    category: defect.category,
  });

  if (existingIssue.prUrl) {
    return {
      mode: env.GITHUB_MODE,
      githubIssue: existingIssue,
      sourceMapping,
      alreadyExisted: true,
    };
  }

  const shortId = defect.id.slice(0, 8);
  const branchName = `synthux/fix-${shortId}`;
  const patchDocPath = `.synthux/fixes/defect-${shortId}.md`;
  const repoFullName = existingIssue.repoFullName;

  const remediationDoc = [
    `# SynthUX Self-Healing Fix Proposal (#${existingIssue.issueNumber})`,
    "",
    `> **Human Review Required:** SynthUX never auto-merges AI-generated changes.`,
    "",
    `- **Defect:** ${defect.title}`,
    `- **Severity:** ${defect.severity}`,
    `- **Page URL:** ${defect.pageUrl}`,
    "",
    `## Candidate Source Files (${sourceMapping.method})`,
    ...sourceMapping.candidateFiles.map((f) => `- \`${f}\``),
    "",
    `_${sourceMapping.disclaimer}_`,
    "",
    `## Proposed Fix Snippet`,
    buildProposedPatchSnippet(defect),
    "",
  ].join("\n");

  let prNumber: number;
  let prUrl: string;

  if (env.GITHUB_MODE === "github" && env.GITHUB_OWNER && env.GITHUB_REPO) {
    const octokit = getOctokit();
    const owner = env.GITHUB_OWNER;
    const repo = env.GITHUB_REPO;

    const baseRef = await octokit.git.getRef({
      owner,
      repo,
      ref: `heads/${env.GITHUB_BASE_BRANCH}`,
    });

    await octokit.git
      .createRef({
        owner,
        repo,
        ref: `refs/heads/${branchName}`,
        sha: baseRef.data.object.sha,
      })
      .catch(() => {
        // Branch may already exist from a prior attempt
      });

    let existingFileSha: string | undefined;
    try {
      const existingFile = await octokit.repos.getContent({
        owner,
        repo,
        path: patchDocPath,
        ref: branchName,
      });
      if (!Array.isArray(existingFile.data) && "sha" in existingFile.data) {
        existingFileSha = existingFile.data.sha;
      }
    } catch {
      existingFileSha = undefined;
    }

    await octokit.repos.createOrUpdateFileContents({
      owner,
      repo,
      path: patchDocPath,
      branch: branchName,
      message: `chore(synthux): propose fix for defect #${existingIssue.issueNumber}`,
      content: Buffer.from(remediationDoc, "utf8").toString("base64"),
      ...(existingFileSha ? { sha: existingFileSha } : {}),
    });

    const pr = await octokit.pulls.create({
      owner,
      repo,
      draft: true,
      title: `[SynthUX Fix Proposal] ${defect.title}`,
      head: branchName,
      base: env.GITHUB_BASE_BRANCH,
      body: [
        `Closes #${existingIssue.issueNumber}`,
        "",
        `### Summary`,
        defect.description,
        "",
        `### Candidate Files`,
        ...sourceMapping.candidateFiles.map((f) => `- \`${f}\``),
        "",
        `> ⚠️ Opened as a **Draft PR** for developer review. Never auto-merged.`,
      ].join("\n"),
    });

    prNumber = pr.data.number;
    prUrl = pr.data.html_url;
  } else {
    prNumber = existingIssue.issueNumber + 1;
    prUrl = `https://github.com/${repoFullName}/pull/${prNumber}`;
  }

  const updated = await prisma.githubIssue.update({
    where: { id: existingIssue.id },
    data: {
      prNumber,
      prUrl,
      syncStatus: "pr_opened",
    },
  });

  return {
    mode: env.GITHUB_MODE,
    githubIssue: updated,
    sourceMapping,
    alreadyExisted: false,
  };
}
