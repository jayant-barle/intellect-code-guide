import {
  diagramCheckTool,
  diagramDoctorTool,
  diagramExportTool,
  diagramRenderTool,
} from "../src/lib/diagram/tools.ts";
import type { ExportFormat } from "../src/lib/diagram/exporter.ts";

const [cmd, ...args] = process.argv.slice(2);
const root = process.cwd();

try {
  if (cmd === "doctor") {
    console.log(JSON.stringify(diagramDoctorTool(root), null, 2));
  } else if (cmd === "check" && args[0]) {
    const res = diagramCheckTool(root, args[0]);
    console.log(JSON.stringify(res, null, 2));
    if (!res.valid) process.exit(1);
  } else if (cmd === "render" && args[0] && args[1]) {
    console.log(JSON.stringify(diagramRenderTool(root, args[0], args[1]), null, 2));
  } else if (cmd === "export" && args[0] && args[1] && args[2]) {
    console.log(
      JSON.stringify(diagramExportTool(root, args[0], args[1], args[2] as ExportFormat), null, 2),
    );
  } else {
    console.error(
      "Usage: diagram-cli.ts <doctor|check <file>|render <in> <out>|export <in> <out> <fmt>>",
    );
    process.exit(1);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
