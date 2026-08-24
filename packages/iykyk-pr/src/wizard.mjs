import { spawnSync } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const WORKFLOW_PATH = ".github/workflows/iykyk.yml";

export function parseArgs(argv) {
  const allowedFlags = new Set(["--help", "-h", "--local", "--print-workflow", "--yes", "-y", "--branch"]);
  const allowedCommands = new Set(["setup-wizard"]);
  const args = new Set();
  let branch = null;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token.startsWith("-")) {
      if (!allowedFlags.has(token)) {
        throw new Error(`Unknown option: ${token}`);
      }
      if (token === "--branch") {
        if (branch !== null) {
          throw new Error("--branch can only be provided once");
        }
        const value = argv[index + 1];
        if (!value || value.startsWith("-")) {
          throw new Error("--branch requires a branch name");
        }
        branch = value.trim();
        if (!branch) {
          throw new Error("--branch requires a branch name");
        }
        if (/\s/.test(branch)) {
          throw new Error("--branch cannot contain whitespace");
        }
        index += 1;
        continue;
      }
      args.add(token);
      continue;
    }
    if (!allowedCommands.has(token)) {
      throw new Error(`Unknown command: ${token}`);
    }
  }
  const local = args.has("--local");
  const printWorkflow = args.has("--print-workflow");
  if (branch && (local || printWorkflow)) {
    throw new Error("--branch can only be used when opening a setup PR");
  }
  if (local && printWorkflow) {
    throw new Error("--local and --print-workflow cannot be used together");
  }
  return {
    branch,
    help: args.has("--help") || args.has("-h"),
    local,
    printWorkflow,
    yes: args.has("--yes") || args.has("-y"),
  };
}

function command(program, args, options = {}) {
  const result = spawnSync(program, args, {
    cwd: options.cwd,
    encoding: "utf8",
    input: options.input,
    env: process.env,
  });
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(`${program} ${args.join(" ")} failed: ${(result.stderr || result.stdout).trim()}`);
  }
  return result;
}

export function githubPreflight(cwd) {
  if (command("gh", ["--version"], { cwd, allowFailure: true }).status !== 0) {
    return { ok: false, reason: "GitHub CLI is not installed" };
  }
  if (command("gh", ["auth", "status"], { cwd, allowFailure: true }).status !== 0) {
    return { ok: false, reason: "GitHub CLI is not authenticated" };
  }
  if (command("gh", ["repo", "view", "--json", "nameWithOwner"], { cwd, allowFailure: true }).status !== 0) {
    return { ok: false, reason: "this directory is not connected to an accessible GitHub repository" };
  }
  return { ok: true };
}

async function exists(filePath) {
  return access(filePath, constants.F_OK).then(() => true, () => false);
}

export async function loadTemplate() {
  return readFile(fileURLToPath(new URL("../templates/iykyk.yml", import.meta.url)), "utf8");
}

export async function installLocally(projectRoot, template) {
  if (template === undefined) template = await loadTemplate();
  const workflowPath = path.join(projectRoot, WORKFLOW_PATH);
  if (await exists(workflowPath)) {
    const current = await readFile(workflowPath, "utf8");
    return { status: current === template ? "current" : "custom", workflowPath };
  }
  await mkdir(path.dirname(workflowPath), { recursive: true });
  await writeFile(workflowPath, template, { flag: "wx" });
  return { status: "created", workflowPath };
}

function repositoryInfo(cwd) {
  const result = command("gh", ["repo", "view", "--json", "nameWithOwner,defaultBranchRef"], { cwd });
  const value = JSON.parse(result.stdout);
  if (!value.nameWithOwner || !value.defaultBranchRef?.name) throw new Error("GitHub repository metadata is incomplete.");
  return { slug: value.nameWithOwner, base: value.defaultBranchRef.name };
}

function remoteWorkflowExists(cwd, slug, base) {
  return command("gh", ["api", `repos/${slug}/contents/${WORKFLOW_PATH}?ref=${encodeURIComponent(base)}`], {
    cwd,
    allowFailure: true,
  }).status === 0;
}

function availableBranch(cwd, slug, preferred = "iykyk/setup") {
  const existsResult = command("gh", ["api", `repos/${slug}/git/ref/heads/${preferred}`], { cwd, allowFailure: true });
  return existsResult.status === 0 ? `${preferred}-${Date.now()}` : preferred;
}

export async function openSetupPr(cwd, template, preferredBranch) {
  if (template === undefined) template = await loadTemplate();
  const { slug, base } = repositoryInfo(cwd);
  if (remoteWorkflowExists(cwd, slug, base)) return { status: "current", slug, base };

  const baseRef = JSON.parse(command("gh", ["api", `repos/${slug}/git/ref/heads/${base}`], { cwd }).stdout);
  const branch = availableBranch(cwd, slug, preferredBranch || "iykyk/setup");
  command("gh", ["api", "--method", "POST", `repos/${slug}/git/refs`, "-f", `ref=refs/heads/${branch}`, "-f", `sha=${baseRef.object.sha}`], { cwd });
  command("gh", [
    "api", "--method", "PUT", `repos/${slug}/contents/${WORKFLOW_PATH}`,
    "-f", "message=Add IYKYK PR questionnaire",
    "-f", `content=${Buffer.from(template, "utf8").toString("base64")}`,
    "-f", `branch=${branch}`,
  ], { cwd });
  const pr = command("gh", [
    "pr", "create", "--repo", slug, "--base", base, "--head", branch,
    "--title", "Add IYKYK PR questionnaire",
    "--body", "Installs IYKYK so future pull requests automatically receive a comprehension questionnaire.",
  ], { cwd }).stdout.trim();
  return { status: "created", slug, base, branch, pr };
}

function printHelp() {
  console.log(`IYKYK setup wizard\n\nUsage:\n  npx iykyk-pr                 Open a setup PR\n  npx iykyk-pr setup-wizard    Open a setup PR\n  npx iykyk-pr --local         Write the workflow locally\n  npx iykyk-pr --print-workflow  Print the reusable caller workflow\n  npx iykyk-pr --help          Show this help`);
}

async function confirmSetupPr() {
  if (!process.stdin.isTTY) return true;
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question("Open a ready-to-merge IYKYK setup PR? (Y/n) ");
  prompt.close();
  return !/^n(?:o)?$/i.test(answer.trim());
}

export async function runWizard(
  argv = process.argv.slice(2),
  cwd = process.cwd(),
  helpers = {},
) {
  const options = parseArgs(argv);
  const confirm = helpers.confirmSetupPr || confirmSetupPr;
  if (options.help) return printHelp();
  if (options.printWorkflow) {
    const template = await loadTemplate();
    console.log(template.trimEnd());
    return { status: "printed", template };
  }

  console.log("\nIYKYK setup wizard\n");
  if (options.local) {
    const result = await installLocally(cwd);
    if (result.status === "created") console.log(`✓ Created ${WORKFLOW_PATH}\n\nCommit and push the file to activate IYKYK.`);
    else if (result.status === "current") console.log("✓ IYKYK is already installed and current.");
    else console.log(`! ${WORKFLOW_PATH} already exists with custom content; left it unchanged.`);
    return result;
  }
  if (!options.yes && !(await confirm())) {
    console.log("No changes made. Run `npx iykyk-pr --local` if you want to write the workflow locally instead.");
    return { status: "cancelled" };
  }

  console.log("Checking GitHub access...");
  const preflight = githubPreflight(cwd);
  if (!preflight.ok) {
    console.log(`! ${preflight.reason}; switching to safe local setup.`);
    const localResult = await installLocally(cwd);
    if (localResult.status === "created") console.log(`✓ Created ${WORKFLOW_PATH}\n\nCommit and push the file to activate IYKYK.`);
    else if (localResult.status === "current") console.log("✓ IYKYK is already installed and current.");
    else console.log(`! ${WORKFLOW_PATH} already exists with custom content; left it unchanged.`);
    return localResult;
  }
  const result = await openSetupPr(cwd, undefined, options.branch);
  if (result.status === "current") {
    console.log(`✓ IYKYK is already installed on ${result.slug}/${result.base}.`);
  } else {
    console.log(`✓ Created workflow on ${result.branch}\n✓ Opened setup PR: ${result.pr}\n\nMerge the PR and IYKYK will run automatically.`);
  }
  return result;
}
