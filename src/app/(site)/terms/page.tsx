import type { Metadata } from "next";
import Link from "next/link";
import { LegalList, LegalPage, LegalSection } from "@/components/LegalPage";
import { site } from "@/data/site";
import { glutenFreeNotice } from "@/lib/order-check";

export const metadata: Metadata = { title: "Ordering terms" };

const phone = (
  <a href={site.phone.href} className="whitespace-nowrap underline">
    {site.phone.display}
  </a>
);

/**
 * The terms for ordering through this website. A draft for the owners'
 * lawyer: the business's legal name, the court named in section 14 and the
 * limits in section 13 are the parts most in need of her eye.
 */
export default function Terms() {
  return (
    <LegalPage
      title="Ordering terms"
      updated="December 12, 2026"
      lead={<>How ordering from {site.name} through this website works, and what you and we agree to when you place an order.</>}
    >
      <LegalSection number={1} title="About these terms">
        <p>
          This website is run by {site.name}, {site.address.street}, {site.address.cityStateZip} (&ldquo;Mack&rsquo;s&rdquo;, &ldquo;we&rdquo;,
          &ldquo;us&rdquo;). These terms apply whenever you order through it: for pickup, or from your phone at a table or at the counter.
        </p>
        <p>
          By placing an order you agree to these terms. If you would rather not, you are always welcome to order by phone at {phone} or in
          person.
        </p>
      </LegalSection>

      <LegalSection number={2} title="Placing an order">
        <LegalList>
          <li>Online orders are for pickup at the restaurant. We do not deliver.</li>
          <li>Ordering is offered while we are open for the season, for the pickup times shown at checkout, up to a week ahead.</li>
          <li>
            An online order can hold up to 10 pies. For a bigger order, please call {phone}.
          </li>
          <li>
            Once we accept a pickup order, we show you the exact pickup time and number and send an email confirmation. If you lose
            your connection during payment, check your order status or call us before ordering again.
          </li>
          <li>
            Now and then we have to turn down or cancel an order: for example if something has run out, the kitchen is full, we have to
            close unexpectedly, or a payment looks wrong. If we cancel an order you have paid for, we refund it in full.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection number={3} title="Your pickup number">
        <p>
          Choose a pickup window at checkout. If your confirmed time is 6:32 PM, your pickup number is 632. Please give the number
          and your name when you pick up. At busy times two orders may share a number.
        </p>
      </LegalSection>

      <LegalSection number={4} title="Prices, tax and tips">
        <LegalList>
          <li>Prices are in US dollars and include New Jersey sales tax. The price you pay is the total shown at checkout.</li>
          <li>Our menu and prices can change. A change does not affect an order you have already placed.</li>
          <li>
            If a price on the site is plainly a mistake, we will get in touch before we make the order, and you can go ahead at the right
            price or cancel for a full refund.
          </li>
          <li>Tips are optional and go to our staff.</li>
        </LegalList>
      </LegalSection>

      <LegalSection number={5} title="Payment">
        <p>
          Online pickup orders are paid by credit or debit card when you place them. Card payments are handled by Square, our payment
          company. Your card details go straight to Square; we never see or keep your card number.
        </p>
        <p>
          When you order from your phone at a table, the page tells you whether to pay by card on your phone or to pay your server. Please
          use only a card you are allowed to use.
        </p>
      </LegalSection>

      <LegalSection number={6} title="Changing or canceling an order, and refunds">
        <LegalList>
          <li>
            You can cancel a pickup order online, for a full refund including any tip, up to the cut-off shown on your confirmation
            (normally two hours before your pickup time).
          </li>
          <li>
            After the cut-off we may already be making your order, so it can no longer be canceled online. Please call {phone} and we will do
            what we can.
          </li>
          <li>To change an order, please call us.</li>
          <li>
            Refunds go back to the card you paid with. We send them right away; your bank may take a few business days to show the money.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection number={7} title="Late pickups">
        <p>
          Pizza is best straight from the oven. If you are running late we will hold your order until we close that day, but we cannot remake
          or refund an order because it was picked up late or not picked up.
        </p>
      </LegalSection>

      <LegalSection number={8} title="If something is wrong with your order">
        <p>
          Please tell us at the counter, or call {phone}, as soon as you can, and we will put it right: we will remake the item or refund
          what you paid for it.
        </p>
      </LegalSection>

      <LegalSection number={9} title="Allergies and gluten free pies">
        <p>
          Our kitchen handles wheat, milk and other allergens, and we cannot guarantee that any item is free of them. Gluten free pies:{" "}
          {glutenFreeNotice} If you have a food allergy, please call us before you order.
        </p>
      </LegalSection>

      <LegalSection number={10} title="Accounts">
        <p>
          You do not need an account to order. If you make one, keep your password to yourself and tell us if you think someone else has used
          your account. We may close an account that is being misused.
        </p>
      </LegalSection>

      <LegalSection number={11} title="Using the website fairly">
        <p>Please do not:</p>
        <LegalList>
          <li>place orders you do not mean to pick up, or orders in someone else&rsquo;s name without their say-so;</li>
          <li>use a card without the cardholder&rsquo;s permission;</li>
          <li>try to get into parts of the site that are not meant for you, or to disrupt or overload it;</li>
          <li>collect information from the site with automated tools.</li>
        </LegalList>
        <p>We may refuse orders from anyone who does.</p>
      </LegalSection>

      <LegalSection number={12} title="Our name, logo and photographs">
        <p>
          The Mack&rsquo;s name and logo, the photographs and the words on this site belong to Mack&rsquo;s or are used with permission.
          Please ask before using them elsewhere.
        </p>
      </LegalSection>

      <LegalSection number={13} title="The website itself">
        <p>
          We work to keep this website running and correct, but we cannot promise it will always be available or free of mistakes. If the
          site is not working, please order by phone.
        </p>
        <p>
          If a problem with the website affects an order, we will put the order right or refund it. Beyond that, for anything arising from
          your use of the website, the most we owe you is the amount you paid for the order concerned.
        </p>
        <p>
          Nothing in these terms limits our responsibility for the food we serve or for injury caused by our carelessness, or takes away any
          right you have under New Jersey consumer protection law.
        </p>
      </LegalSection>

      <LegalSection number={14} title="The law that applies">
        <p>
          New Jersey law applies to these terms and to orders placed through this website. Any dispute that we cannot settle between us will
          be heard in the courts of New Jersey serving Cape May County.
        </p>
      </LegalSection>

      <LegalSection number={15} title="Changes to these terms">
        <p>
          We may update these terms from time to time, and the date at the top shows when we last did. The terms on this page when you place
          an order are the ones that apply to that order.
        </p>
      </LegalSection>

      <LegalSection number={16} title="Contact us">
        <p>
          {site.name}, {site.address.street}, {site.address.cityStateZip}. Phone {phone}. How we look after your details is in our{" "}
          <Link href="/privacy" className="underline">
            privacy notice
          </Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
