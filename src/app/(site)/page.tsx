import Image from "next/image";
import Link from "next/link";
import MapFrame from "@/components/MapFrame";
import { site } from "@/data/site";
import { getSiteStatus } from "@/server/site-status";

export default async function Home() {
  const { season, hours, onlineOrdering } = await getSiteStatus();
  return (
    <>
      <section className="relative flex min-h-[70svh] items-center justify-center overflow-hidden bg-charcoal px-5 py-10 text-center text-white sm:px-6 sm:py-20">
        <Image
          src="/photos/tossing-dough-vintage.jpg"
          alt="A Mack family pizza maker tossing dough in the original shop"
          fill
          preload
          sizes="100vw"
          className="object-cover opacity-30"
        />
        <div className="relative max-w-3xl">
          <h1 className="text-3xl font-bold text-balance sm:text-5xl md:text-6xl">{site.name}</h1>
          <p className="mt-4 text-xl text-balance">{site.tagline}</p>
          <div className="mx-auto mt-6 flex max-w-xs flex-col justify-center gap-3 sm:mt-8 sm:max-w-none sm:flex-row sm:flex-wrap sm:gap-4">
            {onlineOrdering && (
              <Link
                href="/order"
                className="rounded-md bg-white px-8 py-3 text-xl font-bold text-navy hover:bg-sand"
              >
                Order Online
              </Link>
            )}
            <Link
              href="/menu"
              className="rounded-md bg-navy px-8 py-3 text-xl text-white hover:bg-navy/85"
            >
              See the Menu
            </Link>
            <a
              href={site.phone.href}
              className="rounded-md bg-white px-8 py-3 text-xl text-charcoal hover:bg-sand"
            >
              Call Now
            </a>
          </div>
        </div>
      </section>

      {season.closed && (season.headline || season.note) && (
        <section className="border-y border-navy/15 bg-sand px-6 py-12 text-center text-balance wrap-anywhere text-navy">
          {season.headline && <h2 className="text-2xl font-bold sm:text-3xl">{season.headline}</h2>}
          {season.note && <p className="text-xl italic not-first:mt-3 sm:text-2xl">{season.note}</p>}
        </section>
      )}

      <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16">
        <h2 className="text-center text-3xl font-bold sm:text-4xl">Find Us</h2>
        <div className="mt-6 grid overflow-hidden rounded-lg bg-white shadow-sm sm:mt-8 md:grid-cols-2">
          <div className="@container space-y-6 p-5 sm:p-8">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-widest text-navy">
                Address
              </h3>
              <p className="mt-2">
                {site.address.street}
                <br />
                {site.address.cityStateZip}
              </p>
              <p className="mt-1 italic">{site.address.note}</p>
            </div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-widest text-navy">
                Phone
              </h3>
              <p className="mt-2">
                <a href={site.phone.href} className="underline">
                  {site.phone.display}
                </a>
              </p>
            </div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-widest text-navy">
                Hours
              </h3>
              {season.closed ? (
                <p className="mt-2 wrap-anywhere">{season.headline || season.banner || "Closed for the season"}</p>
              ) : (
                <dl className="mt-2 divide-y divide-navy/15 leading-snug">
                  {hours.map((line) => (
                    <div key={line.days} className="flex flex-col gap-x-3 py-2 first:pt-0 last:pb-0 @min-[22rem]:flex-row @min-[22rem]:justify-between">
                      <dt className="font-bold">{line.days}</dt>
                      <dd className="shrink-0 tabular-nums">{line.hours}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
            <a
              href={site.address.mapUrl}
              className="block rounded-md bg-navy px-6 py-2 text-center text-white hover:bg-navy/85 sm:inline-block"
            >
              Get Directions
            </a>
          </div>
          <MapFrame
            src={site.address.mapEmbedUrl}
            title="Map showing Mack's Pizza at 83rd and 3rd Avenue"
            className="h-60 w-full border-0 md:order-first md:h-full md:min-h-96"
          />
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-5 pb-12 sm:px-6 sm:pb-20">
        <h2 className="text-center text-3xl font-bold text-balance sm:text-4xl">The Mack&rsquo;s Legend</h2>
        <div className="mt-6 space-y-6 text-pretty sm:mt-8">
          <p>
            Pizza for the Mack family is a way of life. When our grandfather,
            Anthony Mackrone, &ldquo;Tony Mack&rdquo;, took his Trenton, New
            Jersey tomato pie to the Wildwood boardwalk in 1953, he took his
            wife Lena and four children, Duke, Joe, Kitty and Vincent with him.
            From Nottingham Way to Wildwood Avenue, Tony Mack moved a product
            from quiet success in Trenton to an overnight sensation on the
            Jersey Shore. In 1956, he provided an opportunity to his cousin,
            Frank Manco, to join him in Ocean City and Mack-Manco Pizza was born.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Image
              src="/photos/counter-1950s.jpg"
              alt="The Mack family behind the counter of the original Mack's Pizza"
              width={577}
              height={432}
              className="w-full rounded"
            />
            <Image
              src="/photos/young-pizza-maker.jpg"
              alt="A young member of the Mack family spinning a pizza"
              width={572}
              height={429}
              className="w-full rounded"
            />
          </div>
          <p>
            Six grandchildren followed Tony into the business. The pictures
            displayed here depict just how those grandchildren learned to spin
            pizza at the same time they started to walk, entered the Wildwood
            Baby Parades in pizza-themed floats, poured birch beers from the
            barrel off the front counter and stood by their &ldquo;Uncle Joe
            Mack&rdquo; as he taught them how to work the peel boards.
          </p>
          <p>
            No wonder all six of them still love the business and love the
            product. Most put themselves through college working in Wildwood.
            For Bob Moloney, Tony&rsquo;s second oldest grandson, the passion
            drove him to open another store in Stone Harbor, New Jersey, in 1987.
            After graduating from Trenton State College with his Master&rsquo;s
            Degree in Education, he moved his career to Cape May Court House and
            in honor of the man who started it all, Bob named the new store
            &ldquo;Mackrone&rsquo;s Pizza&hellip;the original Mack&rsquo;s
            Pizza&rdquo; right in Stone Harbor, New Jersey. Now, in the quaint
            town of Stone Harbor, directly between his grandfather&rsquo;s first
            businesses in Wildwood and Ocean City, Bob continues to toss that
            pizza to the enjoyment of the lines of customers who wait patiently
            for the school year to end so Bob can open his doors.
          </p>
          <p>
            This Mack&rsquo;s Pizza of Stone Harbor has developed specialty
            pizzas named after Wildwood Boardwalk landmarks and memories. From
            the &ldquo;Tram Car&rdquo; (a meat lover&rsquo;s pizza) named for
            that annoying but ever-present tram screaming &ldquo;watch the tram
            car please&rdquo; as the Mack kids tossed and sold that pizza over
            the front counter&hellip;to the &ldquo;Golden Nugget&rdquo; (white
            pizza with fresh tomatoes, mushrooms and extra cheese) named for the
            roller coaster ride that preceded the metal skyscraping nightmares
            that now line the boardwalk piers&hellip;to the
            &ldquo;Wildwood&rdquo; (a classic sausage, onion, green pepper and
            extra cheese) named for the classic town itself.
          </p>
          <p>
            In 2024, Tony Mack&rsquo;s great-grandchildren followed in
            their parents&rsquo; footsteps as they worked their way through college
            tossing the original Mack&rsquo;s famous pizza! Come and visit Mike,
            Laura, Nicole, Kevin, Stephen, Sarah and David as they continue
            their Mack&rsquo;s Pizza legacy.
          </p>
        </div>
      </section>
    </>
  );
}
