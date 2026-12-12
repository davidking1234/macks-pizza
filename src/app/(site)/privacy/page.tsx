import type { Metadata } from "next";
import Link from "next/link";
import { LegalList, LegalPage, LegalSection } from "@/components/LegalPage";
import { site } from "@/data/site";

export const metadata: Metadata = { title: "Privacy" };

const phone = (
  <a href={site.phone.href} className="whitespace-nowrap underline">
    {site.phone.display}
  </a>
);

/**
 * The privacy notice. A draft for the owners' lawyer. Every statement here
 * is meant to match what the system does (what `orders`, `customers`,
 * `login_attempts` and `emails` hold, and which outside services are used),
 * so update it when that changes. How long order records are kept
 * (section 5) is a decision for the owners.
 */
export default function Privacy() {
  return (
    <LegalPage
      title="Privacy"
      updated="December 12, 2026"
      lead={<>What {site.name} collects when you use this website or order online, what we do with it, and the choices you have.</>}
    >
      <LegalSection number={1} title="Who we are">
        <p>
          This website is run by {site.name}, {site.address.street}, {site.address.cityStateZip} (&ldquo;Mack&rsquo;s&rdquo;, &ldquo;we&rdquo;,
          &ldquo;us&rdquo;). This notice covers the website and online ordering. You can reach us about it at {phone} or at the counter.
        </p>
      </LegalSection>

      <LegalSection number={2} title="What we collect">
        <p>What you give us when you order:</p>
        <LegalList>
          <li>your name, phone number and email address;</li>
          <li>what you ordered, any note for the kitchen, your pickup time or table, and what you paid, including any tip;</li>
          <li>if you make an account: your sign-in email and a scrambled form of your password that we cannot read.</li>
        </LegalList>
        <p>About payments:</p>
        <LegalList>
          <li>
            Card payments are taken by Square. Your card details go straight from your phone or computer to Square and are never seen or
            stored by us. Square tells us whether the payment went through, the amount, and a reference number.
          </li>
        </LegalList>
        <p>What is recorded automatically:</p>
        <LegalList>
          <li>
            your internet (IP) address, when you sign in, make an account or pay, so that we can stop repeated attempts to guess passwords or
            misuse cards. We keep this for about a day;
          </li>
          <li>
            the ordinary technical records every website host keeps for a short time, such as the address a request came from, the kind of
            browser, and the page asked for.
          </li>
        </LegalList>
        <p>We do not use advertising or visitor-tracking tools on this site.</p>
      </LegalSection>

      <LegalSection number={3} title="What we use it for">
        <LegalList>
          <li>to make your order and hand it to the right person;</li>
          <li>to reach you about your order, and to email your confirmation, a cancellation notice, or a link to reset your password;</li>
          <li>to refund you if an order is canceled;</li>
          <li>to show you your past orders and fill in your details at checkout, if you have an account;</li>
          <li>to keep the sales and tax records a business has to keep;</li>
          <li>to keep the site secure and stop misuse.</li>
        </LegalList>
        <p>
          We email you only about your orders and your account. We do not send marketing email or text messages, and we do not sell your
          details or share them with anyone for advertising.
        </p>
      </LegalSection>

      <LegalSection number={4} title="Who we share it with">
        <p>Only the companies that help us run the service, and only so they can do that job:</p>
        <LegalList>
          <li>Square, which takes card payments and runs our registers, and so receives the details of your order and payment;</li>
          <li>the companies that host this website and its database for us;</li>
          <li>the email service that delivers our order emails.</li>
        </LegalList>
        <p>
          These companies are in the United States. We would also hand over information if the law required it, or to whoever took over the
          restaurant if it ever changed hands, who would have to keep to this notice.
        </p>
      </LegalSection>

      <LegalSection number={5} title="How long we keep it">
        <LegalList>
          <li>Order records: for as long as we need them for our accounts and taxes and to answer any question about an order.</li>
          <li>Your account: until you ask us to close it.</li>
          <li>Internet addresses recorded for security: about a day.</li>
          <li>
            The private links in our emails (to cancel an order or reset a password) are removed from our copy once the email has been sent.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection number={6} title="Cookies and what your browser remembers">
        <LegalList>
          <li>If you sign in to an account, one cookie keeps you signed in. It holds a random code, not your details.</li>
          <li>Your browser remembers what is in your cart, and which table you are at if you scanned a table&rsquo;s code.</li>
          <li>
            During checkout your browser saves a private order code so you can check whether your order went through if you lose your
            connection. It clears the code when the site confirms your order or tells you the payment was declined.
          </li>
          <li>We set no advertising or tracking cookies.</li>
          <li>
            Two parts of the site come from other companies, which may set their own cookies under their own privacy policies: the card form
            at checkout (Square) and the map on our home page (Google).
          </li>
        </LegalList>
        <p>Because we do not track you from site to site, there is nothing for a &ldquo;do not track&rdquo; setting to switch off.</p>
      </LegalSection>

      <LegalSection number={7} title="How we protect it">
        <p>
          The site is served over an encrypted connection. Passwords are stored only in a scrambled form. Card details never reach our
          systems. Staff sign in with their own logins and see only what their job needs. No website can promise perfect security; if your
          information were ever exposed, we would tell you as the law requires.
        </p>
      </LegalSection>

      <LegalSection number={8} title="Your choices">
        <LegalList>
          <li>You can order as a guest, without an account, or by phone or in person.</li>
          <li>
            If you have an account you can change your name, phone number and password under{" "}
            <Link href="/account" className="underline">
              My Account
            </Link>
            .
          </li>
          <li>
            To see, correct or delete what we hold about you, or to close your account, call {phone} or ask at the counter. We may need to
            check it is you, and we keep the sales records the law requires us to keep.
          </li>
        </LegalList>
      </LegalSection>

      <LegalSection number={9} title="Children">
        <p>
          This website is meant for adults placing food orders. We do not knowingly collect information from children under 13. If you
          believe a child has given us their details, please tell us and we will delete them.
        </p>
      </LegalSection>

      <LegalSection number={10} title="Changes to this notice">
        <p>We may update this notice, and the date at the top shows when we last did. If a change is a big one we will say so on the site.</p>
      </LegalSection>

      <LegalSection number={11} title="Contact us">
        <p>
          {site.name}, {site.address.street}, {site.address.cityStateZip}. Phone {phone}. The rules for ordering are in our{" "}
          <Link href="/terms" className="underline">
            ordering terms
          </Link>
          .
        </p>
      </LegalSection>
    </LegalPage>
  );
}
