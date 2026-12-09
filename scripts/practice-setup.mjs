// Sets a database up as the practice site: marks it as practice, opens the
// season, and creates the logins. Run it once on a new practice database.
//
//   DATABASE_URL=... node scripts/practice-setup.mjs            apply to that database
//   node scripts/practice-setup.mjs --sql                       print the SQL instead
//   ... --password some-password                                use one password for every login (local use only)
//
// Starting passcodes are printed once. Each person must choose their own
// password the first time they sign in (the kitchen login keeps its own).
import { randomBytes, scryptSync } from "node:crypto";
import postgres from "postgres";

const args = process.argv.slice(2);
const printSql = args.includes("--sql");
const fixed = args.includes("--password") ? args[args.indexOf("--password") + 1] : undefined;

// The same format as src/server/passwords.ts.
function hashPassword(password) {
  const salt = randomBytes(16);
  const key = scryptSync(password.normalize("NFKC"), salt, 64);
  return ["scrypt", salt.toString("base64url"), key.toString("base64url")].join("$");
}

function passcode() {
  // The same shape as newPasscode in src/server/passwords.ts.
  const words = [
    "olive", "crust", "basil", "oven", "slice", "harbor", "pier", "dune", "gull", "tide", "sauce", "dough", "anchor", "beach", "shell", "wave",
    "sand", "boat", "sail", "crab", "clam", "garlic", "pepper", "tomato", "onion", "cheese", "flour", "peel", "stone", "bridge", "marsh", "heron",
  ];
  const pick = () => words[randomBytes(1)[0] % words.length];
  return [pick(), 1000 + (randomBytes(2).readUInt16BE() % 9000), pick(), pick()].join("-");
}

const people = [
  { name: "David King", username: "david", role: "admin", kitchen: false },
  { name: "Bob Moloney", username: "bob", role: "admin", kitchen: false },
  { name: "Jodi Adamchak", username: "jodi", role: "admin", kitchen: false },
  { name: "Kitchen", username: "kitchen", role: "employee", kitchen: true },
].map((person) => ({ ...person, password: fixed ?? passcode() }));

const quote = (value) => "'" + String(value).replace(/'/g, "''") + "'";
const statements = [
  "update practice_clock set enabled = true",
  // Open the season, keeping whatever the closed-season texts say.
  "update settings set data = data || jsonb_build_object('season', coalesce(data->'season', '{}'::jsonb) || '{\"closed\": false}'::jsonb)",
  ...people.map(
    (person) =>
      "insert into staff (name, username, role, is_kitchen, password_hash, must_change_password) values (" +
      [quote(person.name), quote(person.username), quote(person.role), person.kitchen, quote(hashPassword(person.password)), !person.kitchen && !fixed].join(", ") +
      ") on conflict (username) do update set password_hash = excluded.password_hash, " +
      "must_change_password = excluded.must_change_password, active = true, role = excluded.role",
  ),
];

if (printSql) {
  console.log(statements.join(";\n") + ";");
} else {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("Set DATABASE_URL first, or use --sql to print the SQL.");
    process.exit(1);
  }
  const sql = postgres(url, { onnotice: () => {}, prepare: false });
  try {
    // Never turn the real restaurant's database into a practice one.
    const [real] = await sql`select count(*)::int as count from orders where payment_method = 'card'`;
    if (real.count > 0) {
      console.error("This database holds orders paid with real cards, so it is not a practice database. Nothing was changed.");
      process.exit(1);
    }
    for (const statement of statements) await sql.unsafe(statement);
  } finally {
    await sql.end();
  }
}
console.error("\nLogins (sign-in name / starting passcode):");
for (const person of people) console.error("  " + person.name.padEnd(14) + " " + person.username.padEnd(8) + " " + person.password);
