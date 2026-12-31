// The looks before the fixes, for the before pictures
import { EXTRA as U } from "./ui.mjs"; import { EXTRA as M } from "./motion.mjs";
export const EXTRA = [...U.filter((s) => s.id.startsWith("ui-look-")), ...M.filter((s) => s.id === "motion-look-guide")];
