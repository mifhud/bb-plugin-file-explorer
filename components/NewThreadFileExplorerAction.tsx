import { useEffect, useState } from "react";
import { useBbNavigate } from "@get-bb/plugin-sdk/app";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { RAIL_EVENT, readStoredOpen, toggleRailOpen } from "@/lib/rail-state";
import { registerSurfaceNavigation } from "@/lib/surface-navigation";

export function NewThreadFileExplorerAction() {
  const navigate = useBbNavigate();
  const [open, setOpen] = useState(() => readStoredOpen(true));
  useEffect(() => registerSurfaceNavigation(null, navigate), [navigate]);
  useEffect(() => {
    const onRailEvent = (event: Event) => {
      const next = (event as CustomEvent<boolean>).detail;
      if (typeof next === "boolean") setOpen(next);
    };
    window.addEventListener(RAIL_EVENT, onRailEvent);
    return () => window.removeEventListener(RAIL_EVENT, onRailEvent);
  }, []);
  return (
    <span className="inline-flex" title={open ? "Hide File Explorer" : "Show File Explorer"}>
      <Button type="button" variant="ghost" size="icon" className="size-7"
        aria-label={open ? "Hide File Explorer" : "Show File Explorer"}
        aria-pressed={open}
        onClick={toggleRailOpen}>
        <Icon name="FileText" className="size-4" />
      </Button>
    </span>
  );
}
