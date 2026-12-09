// Adds a staff login to DATABASE_URL, or gives an existing one a new starting
// passcode. Use it for the first admin on a new database; after that, admins
// add logins on the Logins screen.
//
//   DATABASE_URL=... node scripts/add-login.mjs --name "David King" --username david --role admin
//
// Roles: employee, manager, admin. Add --kitchen for a shared kitchen login.
// The starting passcode is printed once; the person chooses their own
// password the first time they sign in (a kitchen login keeps its passcode).
import { randomBytes, scryptSync } from "node:crypto";
import postgres from "postgres";

const args = process.argv.slice(2);
const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const name = value("--name");
const username = value("--username")?.toLowerCase();
const role = value("--role") ?? "employee";
const kitchen = args.includes("--kitchen");

if (!name || !username || !/^[a-z0-9._-]{2,30}$/.test(username) || !["employee", "manager", "admin"].includes(role)) {
  console.error('Usage: node scripts/add-login.mjs --name "Full Name" --username name --role employee|manager|admin [--kitchen]');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL first.");
  process.exit(1);
}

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

const password = passcode();
const sql = postgres(url, { onnotice: () => {}, prepare: false });
try {
  await sql`
    insert into staff (name, username, role, is_kitchen, password_hash, must_change_password)
    values (${name}, ${username}, ${role}, ${kitchen}, ${hashPassword(password)}, ${!kitchen})
    on conflict (username) do update set name = excluded.name, role = excluded.role, is_kitchen = excluded.is_kitchen,
      password_hash = excluded.password_hash, must_change_password = excluded.must_change_password, active = true`;
  // Anyone signed in with the old password is signed out.
  await sql`delete from sessions where staff_id = (select id from staff where username = ${username})`;
} finally {
  await sql.end();
}
console.log(`\nSign-in name: ${username}\nStarting passcode: ${password}\n`);
