import Image from "next/image";

// Placeholder until the real home page is built.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-charcoal p-8 text-center text-white">
      <Image
        src="/brand/logo-white.svg"
        alt="Mack's Pizza of Stone Harbor"
        width={338}
        height={171}
        priority
      />
      <p className="text-lg">A new website is on the way.</p>
      <p className="text-sm text-sand">
        8301 3rd Avenue, Stone Harbor, NJ · (609) 368-6224
      </p>
    </main>
  );
}
