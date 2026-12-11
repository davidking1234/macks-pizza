"use client";

/** The Tour screen on the practice site: start the tour or one chapter of it, and the shorthand to keep by the phone. */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { problemMessage } from "@/lib/api";
import { StaffFrame, useStaff } from "../StaffGate";
import { chapters } from "./chapters";
import { useTour } from "./Tour";

const shorthand: { title: string; codes: { code: string; means: string }[] }[] = [
  {
    title: "Pies",
    codes: [
      { code: "P", means: "large pie" },
      { code: "Mp", means: "My Pie (personal size)" },
      { code: "Gf", means: "gluten free pie" },
      { code: "2 P", means: "two the same" },
      { code: "white", means: "white pie" },
      { code: "yy  yn  ny", means: "white pie: garlic and seasoning, garlic only, seasoning only" },
      { code: "1/2", means: "what follows goes on one half; a second 1/2 starts the other half" },
      { code: "/", means: "start the next pie" },
    ],
  },
  {
    title: "Toppings",
    codes: [
      { code: "pep", means: "pepperoni" },
      { code: "mush", means: "mushrooms" },
      { code: "xch", means: "extra cheese" },
      { code: "sge", means: "sausage" },
      { code: "on", means: "onions" },
      { code: "gp", means: "green peppers" },
      { code: "mb", means: "meatballs" },
      { code: "g", means: "garlic" },
      { code: "spin", means: "spinach" },
      { code: "brocc", means: "broccoli" },
      { code: "rob", means: "broccoli rabe" },
      { code: "chick", means: "chicken" },
      { code: "rrp", means: "red roasted peppers" },
      { code: "tom", means: "fresh tomato" },
      { code: "sdt", means: "sun dried tomatoes" },
      { code: "bo", means: "black olives" },
      { code: "ric", means: "ricotta" },
      { code: "anch", means: "anchovies" },
      { code: "basil", means: "fresh basil" },
      { code: "no on", means: "leave the onions off" },
    ],
  },
  {
    title: "Specialty pies",
    codes: [
      { code: "bw", means: "Boardwalk" },
      { code: "ww", means: "Wildwood" },
      { code: "sb", means: "Sunburn" },
      { code: "tc", means: "Tram Car" },
      { code: "mm", means: "Mack-Manco" },
      { code: "oc", means: "Ocean City" },
      { code: "rc  wc", means: "Crest, red or white" },
      { code: "ga", means: "Glenwood Avenue" },
      { code: "rg", means: "Rio Grande" },
      { code: "gn", means: "Golden Nugget" },
      { code: "ws", means: "White Sand" },
    ],
  },
  {
    title: "How it is made",
    codes: [
      { code: "wd", means: "well done" },
      { code: "lite wd", means: "lightly well done" },
      { code: "lt chz", means: "light cheese" },
      { code: "hb", means: "half baked, not cut" },
      { code: "dc", means: "double cut" },
      { code: "nc", means: "not cut" },
      { code: "cut in 10", means: "a note for the kitchen" },
    ],
  },
  {
    title: "Everything else",
    codes: [
      { code: "sl", means: "slice" },
      { code: "salad", means: "Caesar salad" },
      { code: "dressing", means: "bottle of dressing" },
      { code: "2liter coke", means: "two-liter bottle" },
      { code: "water  juice  birch", means: "bottle of water, bottle of juice, can of birch beer" },
      { code: "soda", means: "fountain drink" },
    ],
  },
  {
    title: "The order itself, on the last line",
    codes: [
      { code: "640", means: "pickup at 6:40" },
      { code: "Jones", means: "the name" },
      { code: "b2", means: "table B2 (eating in)" },
      { code: "to go", means: "ordered at the counter to take away" },
      { code: "paid", means: "already paid" },
      { code: "$56", means: "the amount, if ours is wrong" },
    ],
  },
];

export default function TourPage() {
  const staff = useStaff();
  const tour = useTour();
  const router = useRouter();
  const [busy, setBusy] = useState(-1);
  const [problem, setProblem] = useState("");

  async function begin(chapter: number, fresh = false) {
    setBusy(chapter);
    setProblem("");
    try {
      await tour.start(chapter, fresh);
      router.push(chapters[chapter].steps[0].path);
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setBusy(-1);
    }
  }

  async function carryOn() {
    const place = tour.paused;
    if (!place) return;
    setBusy(place.chapter);
    setProblem("");
    try {
      await tour.resume();
      router.push(chapters[place.chapter].steps[place.step].path);
    } catch (error) {
      setProblem(problemMessage(error));
    } finally {
      setBusy(-1);
    }
  }

  if (!staff.practice) {
    return (
      <StaffFrame>
        <div className="page">
          <div className="inner card">
            <h2>The tour is on the practice site</h2>
            <p className="help">The tour uses made-up orders, so it only runs on the practice site, where nothing can be mixed up with real ones.</p>
            <Link className="btn" href="/staff">
              Back to the board
            </Link>
          </div>
        </div>
      </StaffFrame>
    );
  }

  const done = tour.finished.length;
  return (
    <StaffFrame>
      <div className="page">
        <div className="inner">
          <div className="card">
            <h2>The tour</h2>
            <p className="help">
              About twenty minutes, hands on, or a chapter at a time. It sets the practice site to a pretend Friday at 6:15 PM, points at the real
              buttons and waits while you use them. You can skip any step, go back, or leave and pick it up later.
            </p>
            {problem && (
              <p className="error" role="alert">
                {problem}
              </p>
            )}
            <div className="actions">
              <button type="button" className={`btn${!tour.place && tour.paused ? "" : " primary"}`} disabled={busy >= 0} onClick={() => void begin(0, true)}>
                {busy === 0 ? "Setting up a pretend Friday night…" : done > 0 || tour.place ? "Start again from the beginning" : "Start the tour"}
              </button>
              {!tour.place && tour.paused && (
                <button type="button" className="btn primary" disabled={busy >= 0} onClick={() => void carryOn()}>
                  Carry on where you left off (chapter {tour.paused.chapter + 1})
                </button>
              )}
              {tour.place && (
                <span className="muted">
                  You are part-way through chapter {tour.place.chapter + 1}. The tour card is on the screen it belongs to:{" "}
                  <Link href={chapters[tour.place.chapter].steps[tour.place.step].path}>go there</Link>.
                </span>
              )}
            </div>
          </div>

          <div className="card">
            <h2>Or one chapter at a time</h2>
            <p className="help">
              {done === 0 ? "Each chapter stands on its own." : `You have finished ${done} of ${chapters.length} on this device.`} Starting the first chapter
              clears the pretend Friday and makes a new one. The others carry on with the evening as it is, or make a new one if the practice site has
              been moved off it. If someone else is in the middle of the tour, you join their evening with customers of your own, so neither of you
              loses anything.
            </p>
            <ol className="chapters">
              {chapters.map((chapter, index) => (
                <li key={chapter.id} className={tour.finished.includes(chapter.id) ? "seen" : undefined}>
                  <span className="n" aria-hidden="true">
                    {tour.finished.includes(chapter.id) ? "✓" : index + 1}
                  </span>
                  <span className="what">
                    <b>{chapter.title}</b>
                    <span>
                      {chapter.about}
                      {tour.finished.includes(chapter.id) && " Done."}
                    </span>
                  </span>
                  <button type="button" className="btn" disabled={busy >= 0} onClick={() => void begin(index)} aria-label={`Start chapter ${index + 1}: ${chapter.title}`}>
                    {busy === index ? "Starting…" : tour.finished.includes(chapter.id) ? "Again" : "Start"}
                  </button>
                </li>
              ))}
            </ol>
          </div>

          <div className="card" id="shorthand">
            <h2>Shorthand, to keep by the phone</h2>
            <p className="help">
              What to type in the box at the bottom of the board. Put <kbd>/</kbd> between pies, then the time and the name, for example{" "}
              <kbd>P 1/2 pep / Mp ws wd 650 Kelly</kbd>. The line under the box shows what the site understood before you add it. A word it does not
              know is kept beside the name, so nothing you type is lost.
            </p>
            {shorthand.map((group) => (
              <div key={group.title}>
                <h3 style={{ margin: "14px 0 0", fontSize: 16 }}>{group.title}</h3>
                <ul className="cheats">
                  {group.codes.map((entry) => (
                    <li key={entry.code}>
                      <kbd>{entry.code}</kbd>
                      <span>{entry.means}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </StaffFrame>
  );
}
