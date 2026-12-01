/**
 * Marks every /admin page so globals.css can hide the public header and footer there.
 * Admin is a work tool: its own white top bar (layout.tsx) and the plain light ground.
 */
export default function AdminTemplate({ children }: { children: React.ReactNode }) {
  return <div data-admin>{children}</div>;
}
