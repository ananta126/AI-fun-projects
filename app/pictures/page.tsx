import type { Metadata } from "next";
import { PictureToPdf } from "@/components/pictures/PictureToPdf";

export const metadata: Metadata = {
  title: "Pictures to PDF",
  description: "Turn photos into a single PDF in the browser. Pictures stay on your device.",
};

export default function PicturesPage() {
  return <PictureToPdf />;
}
