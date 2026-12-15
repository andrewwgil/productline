"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";

export function Gallery({ images, alt, print }: { images: string[]; alt: string; print: string | null }) {
  const [active, setActive] = useState(0);
  const src = images[active];
  return (
    <section aria-label="Product images">
      <div className="aspect-square overflow-hidden rounded-[18px] border border-[#e6e5e1] bg-white">
        {src && <img key={src} src={src} alt={alt} className={`explore-in h-full w-full ${src === print ? "object-contain" : "object-cover"}`} />}
      </div>
      {images.length > 1 && (
        <ul className="mt-4 grid grid-cols-5 gap-3">
          {images.map((image, i) => (
            <li key={image}>
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-label={`Image ${i + 1}${image === print ? ", the print file" : ""}`}
                aria-pressed={i === active}
                className={`block aspect-square w-full overflow-hidden rounded-[12px] border-2 bg-white transition ${i === active ? "border-ink" : "border-transparent opacity-80 hover:opacity-100"}`}
              >
                <img src={image} alt="" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
