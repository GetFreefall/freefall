import type { SVGProps } from "react";

export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <rect
        x="5"
        y="5"
        width="14"
        height="14"
        rx="4"
        transform="rotate(-33 12 12)"
        fill="currentColor"
      />
    </svg>
  );
}
