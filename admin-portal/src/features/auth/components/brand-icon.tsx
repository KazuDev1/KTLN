import Image from "next/image";

export function BrandIcon({
  size,
  className = "",
}: {
  size: number;
  className?: string;
}) {
  return (
    <Image
      alt=""
      aria-hidden="true"
      className={`shrink-0 object-contain ${className}`}
      height={size}
      src="/p2p-brand-mark-v2.png"
      width={size}
    />
  );
}
