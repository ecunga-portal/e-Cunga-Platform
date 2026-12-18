/** Small line icons for the header menus. Decorative. */

export type NavGlyphName = 'flow' | 'grid' | 'health' | 'hotel' | 'retail' | 'institution' | 'info' | 'chat' | 'help' | 'truck' | 'users';

const PATHS: Record<NavGlyphName, string> = {
  flow: 'M5 6h4v4H5zM15 14h4v4h-4zM9 8h4a2 2 0 0 1 2 2v4',
  grid: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  health: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z',
  hotel: 'M3 19V9m0 6h18m0 4v-6a3 3 0 0 0-3-3h-7v6M7 12.5h.01',
  retail: 'M4 9h16l-1.5 10h-13zM8 9V7a4 4 0 0 1 8 0v2',
  institution: 'M3 10l9-6 9 6M5 10v8m4-8v8m6-8v8m4-8v8M3 20h18',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  chat: 'M5 5h14v10H9l-4 4z',
  truck: 'M3 6h11v10H3zM14 9h4l3 3.5V16h-7M7.5 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 12 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6 6 0 0 1 3 5.5',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 0 1 4.6 1.3c0 1.7-2.1 2-2.1 3.2M12 17h.01',
};

export function NavGlyph({ name }: { name: NavGlyphName }) {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} fill="none" aria-hidden>
      <path d={PATHS[name]} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
