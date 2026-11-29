// Entry for the single-file preview bundle (scripts/build-preview.mjs). Not used by Next.js.
import { createRoot } from "react-dom/client";
import { OrbitApp } from "@/components/OrbitApp";

createRoot(document.getElementById("root")!).render(<OrbitApp />);
