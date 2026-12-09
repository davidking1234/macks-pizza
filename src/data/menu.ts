/**
 * Mack's Pizza menu: the single source of truth for the website.
 *
 * Each specialty pie is defined once and can be ordered in any size, which is
 * the structure the family wants (Square currently stores every pie three
 * times, once per size).
 *
 * Prices are in cents and include sales tax, as on the printed menu.
 * Price source: the live Square-fed menu, last updated April 17, 2026.
 * Entries marked UNCONFIRMED come from older documents that disagree with
 * each other; see README "Open questions" before relying on them.
 */

export type SizeId = "large" | "myPie" | "glutenFree";
export type PieBase = "red" | "white";

export interface Size {
  id: SizeId;
  name: string;
  detail: string;
}

export const sizes: Size[] = [
  { id: "large", name: "Large Pie", detail: '18" pie, cut in 8 slices' },
  { id: "myPie", name: "My Pie", detail: '12" personal pie' },
  { id: "glutenFree", name: "Gluten Free", detail: '10" gluten free personal pie' },
];

export type PriceBySize = Record<SizeId, number>;

export interface BasePie {
  id: string;
  name: string;
  base: PieBase;
  description: string;
  price: PriceBySize;
}

export const basePies: BasePie[] = [
  {
    id: "traditional",
    name: "Traditional Pie",
    base: "red",
    description: "Cheese and sauce",
    price: { large: 2800, myPie: 1500, glutenFree: 1200 },
  },
  {
    id: "white",
    name: "White Pie",
    base: "white",
    description: "No sauce, extra cheese, ricotta, garlic and seasoning",
    price: { large: 3200, myPie: 1800, glutenFree: 1400 },
  },
];

/** Every specialty pie costs the same in a given size. */
export const specialtyPrice: PriceBySize = {
  large: 4000,
  myPie: 2400,
  glutenFree: 1800,
};

export interface SpecialtyPie {
  id: string;
  name: string;
  base: PieBase;
  /** Short tag shown beside the name, such as "Vegetarian". */
  tag?: string;
  toppings: string[];
}

/** Red pies are made with cheese and sauce unless requested white. */
export const specialtyPies: SpecialtyPie[] = [
  { id: "boardwalk", name: "The Boardwalk", base: "red", toppings: ["Pepperoni", "Mushrooms", "Extra Cheese"] },
  { id: "wildwood", name: "The Wildwood", base: "red", toppings: ["Sausage", "Onions", "Green Peppers", "Extra Cheese"] },
  { id: "sunburn", name: "The Sunburn", base: "red", toppings: ["Sun Dried Tomatoes", "Mushrooms", "Extra Cheese"] },
  { id: "tram-car", name: "The Tram Car", base: "red", toppings: ["Pepperoni", "Sausage", "Meatballs"] },
  { id: "mack-manco", name: "The Mack-Manco", base: "red", toppings: ["Chicken", "Spinach", "Red Roasted Peppers", "Garlic"] },
  { id: "ocean-city", name: "The Ocean City", base: "red", toppings: ["Chicken", "Mushrooms", "Fresh Tomato", "Garlic"] },
  { id: "crest", name: "The Crest", base: "red", tag: "Vegetarian", toppings: ["Spinach", "Broccoli", "Mushrooms", "Garlic", "Black Olives"] },
  { id: "glenwood-avenue", name: "The Glenwood Avenue", base: "red", toppings: ["Sausage", "Broccoli Rabe", "Garlic"] },
  {
    id: "rio-grande",
    name: "The Rio Grande",
    base: "red",
    tag: "Mack's Everything",
    toppings: ["Mushrooms", "Pepperoni", "Sausage", "Onions", "Green Peppers", "Black Olives", "Extra Cheese"],
  },
  { id: "golden-nugget", name: "The Golden Nugget", base: "white", toppings: ["Fresh Tomato", "Mushrooms", "Garlic", "Seasoning"] },
  { id: "white-sand", name: "The White Sand", base: "white", toppings: ["Ricotta Cheese", "Broccoli", "Mushrooms", "Garlic", "Seasoning"] },
];

export const toppings: string[] = [
  "Pepperoni",
  "Mushrooms",
  "Extra Cheese",
  "Sausage",
  "Onions",
  "Green Peppers",
  "Meatballs",
  "Garlic",
  "Fresh Tomato",
  "Sun Dried Tomatoes",
  "Black Olives",
  "Anchovies",
  "Spinach",
  "Broccoli",
  "Red Roasted Peppers",
  "Chicken",
  "Broccoli Rabe",
  "Fresh Basil",
  "Ricotta Cheese",
];

/**
 * UNCONFIRMED. Whole-pie prices are from the April 2024 printed menu; the
 * half-pie prices and a $4 My Pie topping appear only in the 2024 menu
 * details document. No gluten free topping price is written down anywhere.
 */
export const extraToppingPrice = {
  large: { whole: 500, half: 400 },
  myPie: { whole: 300, half: 300 },
  glutenFree: null,
  slice: { whole: 100 },
} as const;

/** Requests a customer can make, from the 2024 menu details document. */
export const pieOptions = {
  redOnly: ["Extra cheese", "Light cheese", "No cheese", "Extra sauce", "Light sauce"],
  whiteOnly: ["No ricotta", "No garlic", "No seasoning", "Extra ricotta", "Extra garlic", "Extra seasoning"],
  cooking: ["Well done", "Lightly cooked", "Half baked (not cut)"],
  cutting: ["Double cut", "Not cut"],
} as const;

export interface SimpleItem {
  id: string;
  name: string;
  description?: string;
  price: number;
  /** True for items sold at the counter only, not for online pickup. */
  inStoreOnly?: boolean;
}

export const salads: SimpleItem[] = [
  {
    id: "caesar",
    name: "Mack's Caesar Salad",
    description:
      "Romaine lettuce, parmesan, croutons and Mack's own home made Caesar vinaigrette, made with pure EVOO, red wine vinegar, lemon, garlic and spices",
    price: 1000,
  },
  { id: "dressing-side", name: "Side of Dressing", price: 100 },
  { id: "dressing-bottle", name: "Bottle of Dressing", description: "Mack's own home made Caesar vinaigrette", price: 800 },
];

export const sides: SimpleItem[] = [
  { id: "topping-side", name: "Side of a Topping", description: "Chicken, olives, sauce and so on", price: 400 },
];

export const drinks: SimpleItem[] = [
  // UNCONFIRMED: Square says $8, the printed menu and details document say $6.
  { id: "two-liter", name: "Two Liter Soda", description: "Coke, Diet Coke or Sprite. Take out only", price: 800 },
  { id: "water", name: "Bottle of Water", price: 300 },
  { id: "juice", name: "Bottle of Juice", price: 300 },
  { id: "birch-beer", name: "Can of Birch Beer", price: 300 },
  { id: "fountain", name: "Fountain Drink", description: "One size, 16 oz", price: 300, inStoreOnly: true },
];

export const slices: SimpleItem[] = [
  { id: "slice", name: "Slice", price: 500, inStoreOnly: true },
];
