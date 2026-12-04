/**
 * The landing page's white line drawings (Story 10.1), as in the prototype: a sword, an open book and a few dots.
 * Decorative, drawn in the text colour.
 */
type DrawingProps = { readonly className?: string };

export function Sword({ className }: DrawingProps) {
  return (
    <svg className={className} viewBox="0 0 160 140" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" focusable="false">
      {/* The blade, with its fuller. */}
      <path d="M4 4l30 5 72 66-16 16L12 32Z" />
      <path d="M4 4l94 79" />
      {/* The guard, with a round end on each side. */}
      <path d="M121 67l7 7-40 36-7-7Z" />
      <circle cx="127" cy="66" r="6" />
      <circle cx="82" cy="112" r="6" />
      {/* The grip and the pommel. */}
      <path d="M114 93l22 20M104 102l22 21" />
      <path d="M120 98l-9 9M127 104l-9 10M134 111l-9 10" />
      <path d="M140 109c8 0 14 5 16 10-1 8-9 15-18 17-6-3-10-8-10-15Z" />
    </svg>
  );
}

export function OpenBook({ className }: DrawingProps) {
  return (
    <svg className={className} viewBox="0 0 200 130" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" focusable="false">
      {/* The two open pages. */}
      <path d="M100 22C84 4 66 0 46 12L8 96c22-12 60-16 86 12Z" />
      <path d="M100 22c20-18 44-22 78-8l-16 88c-30-12-52-10-68 6Z" />
      {/* The pages underneath, and the cover. */}
      <path d="M8 96l-4 14c30-9 62-9 84 6 5 4 10 4 14 0 20-14 46-14 72 2l22-92-16-12" />
      <path d="M6 103c30-11 62-9 86 9M166 109c-26-13-50-12-68 3M186 20l-20 89" />
      {/* Lines of text. */}
      <path d="M48 34c14-6 26-4 36 4M40 52c16-6 30-4 40 5M33 70c17-6 32-4 43 6M120 36c14-7 26-8 42-4M116 55c14-6 28-7 43-3M112 74c15-5 29-6 44-2" />
    </svg>
  );
}

export function Dots({ className }: DrawingProps) {
  return (
    <svg className={className} viewBox="0 0 100 100" fill="currentColor" aria-hidden="true" focusable="false">
      <circle cx="54" cy="14" r="7" />
      <circle cx="14" cy="42" r="13" />
      <circle cx="34" cy="86" r="13" />
      <circle cx="88" cy="84" r="7" />
    </svg>
  );
}
