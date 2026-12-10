// One drawn icon family: 20px grid, 1.6 stroke, round caps. Always decorative (aria-hidden); the words beside
// them carry the meaning.
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 20, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 10.5l3.5 3.5 7.5-8" />
  </Svg>
);
export const IconX = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
  </Svg>
);
export const IconClock = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="10" cy="10" r="6.5" />
    <path d="M10 6.5V10l2.5 1.5" />
  </Svg>
);
export const IconPot = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 9h13M4.5 9v4.5a2.5 2.5 0 002.5 2.5h6a2.5 2.5 0 002.5-2.5V9" />
    <path d="M8 6.5c0-1 .8-1 .8-2M11.2 6.5c0-1 .8-1 .8-2" />
  </Svg>
);
export const IconBag = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 7h11l-1 9h-9l-1-9z" />
    <path d="M7.5 7V6a2.5 2.5 0 015 0v1" />
  </Svg>
);
export const IconArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 10h11.5M11 5.5l4.5 4.5-4.5 4.5" />
  </Svg>
);
export const IconArrowLeft = (p: IconProps) => (
  <Svg {...p}>
    <path d="M16 10H4.5M9 5.5L4.5 10 9 14.5" />
  </Svg>
);
export const IconDoor = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.5 16.5V4.5a1 1 0 011-1h7a1 1 0 011 1v12M3.5 16.5h13" />
    <path d="M11.5 10.5h.01" strokeWidth={2.4} />
  </Svg>
);
export const IconSlash = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="10" cy="10" r="6.5" />
    <path d="M5.5 14.5l9-9" />
  </Svg>
);
export const IconAlert = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="10" cy="10" r="6.5" />
    <path d="M10 6.5v4" />
    <path d="M10 13.5h.01" strokeWidth={2.4} />
  </Svg>
);
export const IconSearch = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9" cy="9" r="5" />
    <path d="M13 13l3.5 3.5" />
  </Svg>
);
export const IconDot = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="10" cy="10" r="3.5" fill="currentColor" stroke="none" />
  </Svg>
);
export const IconCircle = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="10" cy="10" r="3.5" />
  </Svg>
);
export const IconPlus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M10 4.5v11M4.5 10h11" />
  </Svg>
);
export const IconMinus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 10h11" />
  </Svg>
);
export const IconSignOut = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 4.5H5.5a1 1 0 00-1 1v9a1 1 0 001 1H8" />
    <path d="M11.5 6.5L15 10l-3.5 3.5M15 10H8" />
  </Svg>
);
