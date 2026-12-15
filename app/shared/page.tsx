import type { Metadata } from "next";
import { Gallery } from "./gallery";

export const metadata: Metadata = {
  title: "My Shop",
  description: "Surprise products made in your Printify shop, newest first.",
};

export default function SharedPage() {
  return <Gallery />;
}
