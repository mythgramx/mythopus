import { Brain, Cable, Component, GalleryVerticalEnd, LayoutGrid, LayoutGridCircles, LibraryBig } from "lucide-react";

/**
 * The glyph every surface uses for a destination. The sidebar, the pages, the `/` palette and
 * Settings all read this map, so changing an icon here changes it everywhere at once.
 */
export const NAV_ICONS = {
  context: GalleryVerticalEnd,
  memory: Brain,
  knowledge: LibraryBig,
  skills: LayoutGridCircles,
  agents: Component,
  workspace: LayoutGrid,
  integrations: Cable,
} as const;

export type NavIconName = keyof typeof NAV_ICONS;

export function NavIcon({ name, size = 17, className }: { name: NavIconName; size?: number; className?: string }) {
  const Icon = NAV_ICONS[name];
  return <Icon size={size} className={className} />;
}
