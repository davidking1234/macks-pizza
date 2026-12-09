import { now } from "@/server/clock";
import { db } from "@/server/db";
import { currentStaff, route } from "@/server/request";

/** Who is signed in, for the staff screens. `user` is null when nobody is. */
export const GET = route(async () => {
  const user = await currentStaff();
  const current = await now(db());
  return {
    user: user && {
      name: user.name,
      username: user.username,
      role: user.role,
      realRole: user.realRole,
      isKitchen: user.isKitchen,
      mustChangePassword: user.mustChangePassword,
    },
    practice: current.practice,
    now: { date: current.date, minutes: current.minutes, pretend: current.pretend },
  };
});
