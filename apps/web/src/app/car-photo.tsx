import Image from "next/image";
import { isAllowedListingImageUrl } from "@/lib/listing-images";

export function CarPhoto({ src, eager = false }: { src?: string | null; eager?: boolean }) {
  return src && isAllowedListingImageUrl(src)
    ? <Image className="listing-thumbnail" src={src} alt="" width={100} height={68} loading={eager ? "eager" : "lazy"} referrerPolicy="no-referrer" unoptimized />
    : null;
}
