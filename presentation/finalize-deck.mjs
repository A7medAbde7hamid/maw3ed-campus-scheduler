import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const skillDir = "C:/Users/a7med/.codex/plugins/cache/openai-primary-runtime/presentations/26.1026.10807/skills/Presentations";
const { finalizePresentation } = await import(pathToFileURL(path.join(skillDir, "container_tools/artifact_tool_utils.mjs")).href);
const buildDir = path.join(root, ".presentation-build");
const result = await finalizePresentation({
  explicitTotalSlideCount: 5,
  requiredNativeTableOwnerSlides: [],
  requiredNativeChartOwnerSlides: [],
  workspaceDir: root,
  candidatePath: path.join(buildDir, "maw3ed-project-presentation-draft.pptx"),
  finalPath: path.join(root, "presentation", "Maw3ed-project-overview-v3.pptx"),
  pythonExecutable: "C:/Users/a7med/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe",
  integrityValidatorPath: path.join(skillDir, "container_tools/inspect_presentation_package_integrity.py"),
  layoutValidatorPath: path.join(skillDir, "container_tools/inspect_presentation_layout_geometry.py"),
  layoutArgs: ["--expected-slide-size-emu", "12192000,6858000", "--validate-bullet-geometry", "--validate-heading-fit"],
  fontPolicy: { basis: "design", families: ["Aptos"], scriptFonts: { cs: "Aptos" } },
  verifyArtifactToolImport: true,
  receiptPath: path.join(buildDir, "Maw3ed-project-overview-v3.validation.json"),
});
console.log(JSON.stringify(result, null, 2));
