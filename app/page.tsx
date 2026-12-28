import { OrbitApp } from "@/components/OrbitApp";
import { ErrorScreen } from "@/components/ui/ErrorScreen";

export default function Page() {
  // A screen that fails to draw shows a way back in, not a white page
  return (
    <ErrorScreen>
      <OrbitApp />
    </ErrorScreen>
  );
}
