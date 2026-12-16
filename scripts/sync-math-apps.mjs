import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const blogRoot = path.resolve(__dirname, "..");

const cleanEnv = { ...process.env };
for (const key of Object.keys(cleanEnv)) {
  const lower = key.toLowerCase();
  if (
    (lower.startsWith("npm_config_") && !lower.includes("proxy")) ||
    lower === "npm_execpath" ||
    lower === "npm_package_json" ||
    lower === "npm_lifecycle_event"
  ) {
    delete cleanEnv[key];
  }
}

function runCmd(command, args, cwd) {
  if (process.platform === "win32") {
    return spawnSync(
      "cmd.exe",
      ["/d", "/s", "/c", [command, ...args].join(" ")],
      {
        cwd,
        env: cleanEnv,
        stdio: "inherit",
        shell: false,
      }
    );
  }
  return spawnSync(command, args, {
    cwd,
    env: cleanEnv,
    stdio: "inherit",
    shell: false,
  });
}

const apps = [
  {
    name: "math-machina",
    sourceDir: path.join(blogRoot, "submodules", "math-machina"),
    buildArgs: ["run", "build:web"],
    destDir: path.join(blogRoot, "public", "apps", "math-machina"),
  },
  {
    name: "math-sprout",
    sourceDir: path.join(blogRoot, "submodules", "math-sprout-kids"),
    buildArgs: ["run", "build"],
    destDir: path.join(blogRoot, "public", "apps", "math-sprout"),
  },
];

let triedSubmoduleInit = false;

for (const app of apps) {
  const pkgJsonPath = path.join(app.sourceDir, "package.json");
  if (!existsSync(pkgJsonPath) && !triedSubmoduleInit) {
    triedSubmoduleInit = true;
    process.stdout.write(
      "[sync:apps] Submodule sources missing, running git submodule update --init --recursive...\n"
    );
    runCmd("git", ["submodule", "update", "--init", "--recursive"], blogRoot);
  }

  if (!existsSync(pkgJsonPath)) {
    process.stderr.write(
      `[sync:apps] Missing submodule source for ${app.name}: ${app.sourceDir}\n`
    );
    process.exit(1);
  }

  const nodeModulesDir = path.join(app.sourceDir, "node_modules");
  if (!existsSync(nodeModulesDir)) {
    process.stdout.write(`[sync:apps] Installing dependencies for ${app.name}...\n`);
    const installRes = runCmd("npm", ["ci", "--no-audit", "--no-fund"], app.sourceDir);
    if (installRes.status !== 0) {
      process.stderr.write(`[sync:apps] Failed to install dependencies for ${app.name}\n`);
      process.exit(installRes.status ?? 1);
    }
  }

  process.stdout.write(`[sync:apps] Building ${app.name}...\n`);
  const buildRes = runCmd("npm", app.buildArgs, app.sourceDir);
  if (buildRes.status !== 0) {
    process.stderr.write(`[sync:apps] Failed to build ${app.name}\n`);
    process.exit(buildRes.status ?? 1);
  }

  const distDir = path.join(app.sourceDir, "dist");
  if (!existsSync(distDir)) {
    process.stderr.write(`[sync:apps] Missing dist output: ${distDir}\n`);
    process.exit(1);
  }

  rmSync(app.destDir, { recursive: true, force: true });
  mkdirSync(app.destDir, { recursive: true });
  cpSync(distDir, app.destDir, { recursive: true });
  process.stdout.write(`[sync:apps] Synced ${distDir} -> ${app.destDir}\n`);
}
