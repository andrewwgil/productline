import type { Metadata } from "next";
import { ArcadeLoader } from "./loader";

export const metadata: Metadata = {
  title: "Prize Wheel · Product Line",
  description: "Spin for an item, a pattern style, and a palette, then watch the cabinet print a real Printify product.",
};

export default function ArcadePage() {
  return <ArcadeLoader />;
}
