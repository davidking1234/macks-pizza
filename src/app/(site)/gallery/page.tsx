import type { Metadata } from "next";
import Image from "next/image";

export const metadata: Metadata = {
  title: "Gallery",
  description: "Photos from seven decades of Mack's Pizza, from the Wildwood boardwalk to Stone Harbor.",
};

/** To add a photo: put the file in public/photos and add a line here. */
const photos = [
  { src: "/photos/counter-1950s.jpg", alt: "The Mack family behind the counter of the original Mack's Pizza", caption: "Behind the counter at the original Mack's.", width: 577, height: 432 },
  { src: "/photos/tossing-dough-vintage.jpg", alt: "A Mack family pizza maker tossing dough in the original shop", caption: "Tossing dough the way Tony Mack taught it.", width: 1080, height: 1082 },
  { src: "/photos/young-pizza-maker.jpg", alt: "A young member of the Mack family spinning a pizza", caption: "The grandchildren learned to spin pizza about when they learned to walk.", width: 572, height: 429 },
  { src: "/photos/tossing-dough.jpg", alt: "Dough spinning in the air in the Stone Harbor kitchen", caption: "Still hand tossed, every pie.", width: 1600, height: 1200 },
  { src: "/photos/pies.jpg", alt: "Mack's pizzas fresh from the oven", caption: "Fresh from the oven at 83rd and 3rd.", width: 1080, height: 1109 },
];

export default function Gallery() {
  return (
    <div className="mx-auto max-w-5xl px-5 py-10 sm:px-6 sm:py-16">
      <h1 className="text-center text-4xl font-bold sm:text-5xl">Gallery</h1>
      <p className="mx-auto mt-4 max-w-2xl text-center text-xl text-balance">
        Seven decades of the Mack family and their pizza, from the Wildwood boardwalk to Stone Harbor.
      </p>
      <ul className="mt-7 grid gap-6 sm:mt-10 sm:flex sm:flex-wrap sm:justify-center">
        {photos.map((photo) => (
          <li key={photo.src} className="overflow-hidden rounded-lg bg-white shadow-sm sm:w-[calc(50%-0.75rem)]">
            <figure>
              <Image src={photo.src} alt={photo.alt} width={photo.width} height={photo.height} sizes="(min-width: 1024px) 476px, (min-width: 640px) 50vw, 100vw" className="aspect-[4/3] w-full bg-sand object-cover" />
              <figcaption className="px-5 py-3 leading-snug text-pretty italic">{photo.caption}</figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </div>
  );
}
