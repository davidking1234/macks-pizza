/**
 * The one sign-in everyone trying the practice site shares. It is public on
 * purpose: the practice site holds only made-up orders and takes no real
 * money. The server never accepts it on the real site (`loginStaff`).
 */
export const PRACTICE_LOGIN = { username: "mackspizza", password: "password", name: "Mack's Pizza" } as const;
