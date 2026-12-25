// Run with: npx ts-node prisma/seed-global.ts
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const globalProducts = [
  { barcode: "8901072100011", name: "Pepsi 500ml", brand: "Pepsi", category: "Beverages" },
  { barcode: "8901072100028", name: "Coca-Cola 500ml", brand: "Coca-Cola", category: "Beverages" },
  { barcode: "8901072100035", name: "Sprite 500ml", brand: "Sprite", category: "Beverages" },
  { barcode: "8901072100042", name: "Fanta Orange 500ml", brand: "Fanta", category: "Beverages" },
  { barcode: "8901072100059", name: "7Up 500ml", brand: "7Up", category: "Beverages" },
  { barcode: "8901072100066", name: "Coca-Cola Zero 500ml", brand: "Coca-Cola", category: "Beverages" },
  { barcode: "8901072100073", name: "Pepsi Max 500ml", brand: "Pepsi", category: "Beverages" },
  { barcode: "8901072100080", name: "Mirinda Orange 500ml", brand: "Mirinda", category: "Beverages" },
  { barcode: "8901072100097", name: "Mountain Dew 500ml", brand: "Mountain Dew", category: "Beverages" },
  { barcode: "8901072100103", name: "Sting Energy Drink 250ml", brand: "Sting", category: "Beverages" },
  { barcode: "8901072100110", name: "Thums Up 500ml", brand: "Thums Up", category: "Beverages" },
  { barcode: "8901072100127", name: "Limca 500ml", brand: "Limca", category: "Beverages" },
  { barcode: "8901072100134", name: "Kinley Water 1L", brand: "Kinley", category: "Water" },
  { barcode: "8901072100141", name: "Kinley Water 500ml", brand: "Kinley", category: "Water" },
  { barcode: "8901072100158", name: "Aquafina Water 1L", brand: "Aquafina", category: "Water" },
  { barcode: "8901072100165", name: "Aquafina Water 500ml", brand: "Aquafina", category: "Water" },
  { barcode: "8901072100172", name: "Nescafe Instant Coffee 200g", brand: "Nescafe", category: "Coffee & Tea" },
  { barcode: "8901072100189", name: "Nescafe Classic 100g", brand: "Nescafe", category: "Coffee & Tea" },
  { barcode: "8901072100196", name: "Lipton Yellow Label Tea 100pk", brand: "Lipton", category: "Coffee & Tea" },
  { barcode: "8901072100202", name: "Lipton Green Tea 50pk", brand: "Lipton", category: "Coffee & Tea" },
  { barcode: "8901072100219", name: "Milo 500g", brand: "Milo", category: "Beverages" },
  { barcode: "8901072100226", name: "Horlicks 500g", brand: "Horlicks", category: "Beverages" },
  { barcode: "8901072100233", name: "Ovaltine 500g", brand: "Ovaltine", category: "Beverages" },
  { barcode: "8901072100240", name: "Bread White 400g", brand: "Modern", category: "Bakery" },
  { barcode: "8901072100257", name: "Bread Brown 400g", brand: "Modern", category: "Bakery" },
  { barcode: "8901072100264", name: "Milk Fresh 1L", brand: "Anchor", category: "Dairy" },
  { barcode: "8901072100271", name: "Milk Fresh 500ml", brand: "Anchor", category: "Dairy" },
  { barcode: "8901072100288", name: "Yogurt Plain 1L", brand: "Anchor", category: "Dairy" },
  { barcode: "8901072100295", name: "Butter Salted 250g", brand: "Anchor", category: "Dairy" },
  { barcode: "8901072100301", name: "Cheese Cheddar 200g", brand: "Anchor", category: "Dairy" },
  { barcode: "8901072100318", name: "Eggs 12pk", brand: "Fresh Farm", category: "Dairy" },
  { barcode: "8901072100325", name: "Eggs 6pk", brand: "Fresh Farm", category: "Dairy" },
  { barcode: "8901072100332", name: "Rice White 5kg", brand: "Sunrice", category: "Grains" },
  { barcode: "8901072100349", name: "Rice Basmati 5kg", brand: "Sunrice", category: "Grains" },
  { barcode: "8901072100356", name: "Pasta Penne 500g", brand: "Barilla", category: "Grains" },
  { barcode: "8901072100363", name: "Pasta Spaghetti 500g", brand: "Barilla", category: "Grains" },
  { barcode: "8901072100370", name: "Flour Wheat 1kg", brand: "Pillsbury", category: "Grains" },
  { barcode: "8901072100387", name: "Sugar White 1kg", brand: "Maldives Sugar", category: "Groceries" },
  { barcode: "8901072100394", name: "Salt Table 500g", brand: "Maldives Salt", category: "Groceries" },
  { barcode: "8901072100400", name: "Cooking Oil Vegetable 1L", brand: "Crisp", category: "Groceries" },
  { barcode: "8901072100417", name: "Cooking Oil Olive 500ml", brand: "Bertolli", category: "Groceries" },
  { barcode: "8901072100424", name: "Ketchup Tomato 500g", brand: "Heinz", category: "Condiments" },
  { barcode: "8901072100431", name: "Mayonnaise 500g", brand: "Hellmanns", category: "Condiments" },
  { barcode: "8901072100448", name: "Mustard Yellow 200g", brand: "Frenchs", category: "Condiments" },
  { barcode: "8901072100455", name: "Soy Sauce 500ml", brand: "Kikkoman", category: "Condiments" },
  { barcode: "8901072100462", name: "Vinegar White 500ml", brand: "Heinz", category: "Condiments" },
  { barcode: "8901072100479", name: "Chilli Sauce 500g", brand: "Sriracha", category: "Condiments" },
  { barcode: "8901072100486", name: "Biscuits Marie 200g", brand: "McVities", category: "Snacks" },
  { barcode: "8901072100493", name: "Biscuits Digestive 250g", brand: "McVities", category: "Snacks" },
  { barcode: "8901072100509", name: "Chips Potato 150g", brand: "Lays", category: "Snacks" },
  { barcode: "8901072100516", name: "Chips BBQ 150g", brand: "Lays", category: "Snacks" },
  { barcode: "8901072100523", name: "Chips Sour Cream 150g", brand: "Lays", category: "Snacks" },
  { barcode: "8901072100530", name: "Chocolate Bar 100g", brand: "Cadbury", category: "Confectionery" },
  { barcode: "8901072100547", name: "Chocolate Milk 100g", brand: "Cadbury", category: "Confectionery" },
  { barcode: "8901072100554", name: "Candy Mints 50g", brand: "Mentos", category: "Confectionery" },
  { barcode: "8901072100561", name: "Gum Spearmint 30pk", brand: "Wrigleys", category: "Confectionery" },
  { barcode: "8901072100578", name: "Soap Bar 100g", brand: "Dove", category: "Personal Care" },
  { barcode: "8901072100585", name: "Shampoo 200ml", brand: "Head & Shoulders", category: "Personal Care" },
  { barcode: "8901072100592", name: "Conditioner 200ml", brand: "Pantene", category: "Personal Care" },
  { barcode: "8901072100608", name: "Toothpaste 100g", brand: "Colgate", category: "Personal Care" },
  { barcode: "8901072100615", name: "Toothbrush Soft", brand: "Oral-B", category: "Personal Care" },
  { barcode: "8901072100622", name: "Deodorant Spray 150ml", brand: "Rexona", category: "Personal Care" },
  { barcode: "8901072100639", name: "Detergent Powder 1kg", brand: "Tide", category: "Household" },
  { barcode: "8901072100646", name: "Detergent Liquid 1L", brand: "Surf Excel", category: "Household" },
  { barcode: "8901072100653", name: "Dish Soap 500ml", brand: "Joy", category: "Household" },
  { barcode: "8901072100660", name: "All Purpose Cleaner 500ml", brand: "Mr Muscle", category: "Household" },
  { barcode: "8901072100677", name: "Toilet Tissue 12pk", brand: "Kleenex", category: "Household" },
  { barcode: "8901072100684", name: "Paper Towels 6pk", brand: "Bounty", category: "Household" },
  { barcode: "8901072100691", name: "Tissues Facial 100pk", brand: "Kleenex", category: "Household" },
  { barcode: "8901072100707", name: "Mineral Water 1.5L", brand: "Aquafina", category: "Water" },
  { barcode: "8901072100714", name: "Orange Juice 1L", brand: "Minute Maid", category: "Beverages" },
  { barcode: "8901072100721", name: "Apple Juice 1L", brand: "Minute Maid", category: "Beverages" },
  { barcode: "8901072100738", name: "Honey 500g", brand: "Manuka", category: "Groceries" },
  { barcode: "8901072100745", name: "Jam Strawberry 500g", brand: "Smuckers", category: "Condiments" },
  { barcode: "8901072100752", name: "Peanut Butter 500g", brand: "Skippy", category: "Groceries" },
  { barcode: "8901072100769", name: "Nutella Spread 400g", brand: "Nutella", category: "Confectionery" },
  { barcode: "8901072100776", name: "Cereal Corn Flakes 500g", brand: "Kelloggs", category: "Breakfast" },
  { barcode: "8901072100783", name: "Oats Rolled 500g", brand: "Quaker", category: "Breakfast" },
  { barcode: "8901072100790", name: "Baked Beans 400g", brand: "Heinz", category: "Canned Food" },
  { barcode: "8901072100806", name: "Tuna Chunks 185g", brand: "John West", category: "Canned Food" },
];

async function main() {
  console.log("Seeding global products...");
  let created = 0;
  let skipped = 0;
  for (const product of globalProducts) {
    const existing = await prisma.masterProduct.findUnique({ where: { barcode: product.barcode } });
    if (!existing) {
      await prisma.masterProduct.create({ data: product });
      created++;
    } else {
      skipped++;
    }
  }
  console.log(`Done: ${created} created, ${skipped} skipped`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
