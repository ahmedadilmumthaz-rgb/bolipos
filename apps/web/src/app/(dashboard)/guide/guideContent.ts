/**
 * BoliPOS User Guide content.
 *
 * MAINTENANCE RULE: whenever a feature is added or changed, update the relevant
 * section below, add an entry to GUIDE_CHANGELOG and bump GUIDE_UPDATED /
 * GUIDE_VERSION. See docs/USER_GUIDE_MAINTENANCE.md for the checklist.
 */

export const GUIDE_VERSION = "2027.01";
export const GUIDE_UPDATED = "1 January 2027";

export interface GuideStep {
  title: string;
  detail: string;
}

export interface GuideImage {
  src: string;
  alt: string;
  caption: string;
}

export interface GuideLink {
  label: string;
  href: string;
}

export interface GuideSection {
  id: string;
  group: string;
  title: string;
  summary: string;
  images?: GuideImage[];
  steps: GuideStep[];
  tips?: string[];
  note?: string;
  links?: GuideLink[];
}

export const GUIDE_GROUPS = [
  "Start Here",
  "Catalogue & Stock",
  "Selling",
  "Customers & Growth",
  "Finance & Admin",
] as const;

export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: "getting-started",
    group: "Start Here",
    title: "Getting Started & Setting Up Your Shop",
    summary: "Sign in, understand the Executive dashboard, finish the setup checklist and configure your store basics.",
    images: [
      {
        src: "/guide/executive.png",
        alt: "Executive dashboard with setup checklist and sales charts",
        caption: "The Executive dashboard is your daily starting point: greeting, setup checklist, sales charts and alerts.",
      },
    ],
    steps: [
      {
        title: "Sign in to your store",
        detail: "Open your BoliPOS URL, enter your Store ID, then your email and password. If you are staff assigned to one outlet, you can also enter the outlet code or leave it blank. After signing in you land on the Executive dashboard.",
      },
      {
        title: "Review the Executive dashboard",
        detail: "The greeting shows the date and the active outlet. Net Sales shows the last 30 days of daily net revenue with Revenue / Count toggle. Today so far compares today's sales against yesterday or the same weekday last week. This month summarises revenue, profit, cash position, receivables, risks and top products/customers/suppliers.",
      },
      {
        title: "Finish the setup checklist",
        detail: "The \"Finish setting up your shop\" card shows completed and remaining steps. Click a pending step to open the relevant page, or use Hide/Show to collapse the card. Typical steps are business details, first product, taxes, payment methods, first customer, inviting your team and taking your store online.",
      },
      {
        title: "Choose your business mode",
        detail: "Open Settings from the sidebar and use the General section. Choose Retail Shop, Restaurant, Cafe, Spa & Wellness, Wholesale or Hybrid. The mode controls which modules and menu items appear, and can differ per outlet.",
      },
      {
        title: "Set currency, timezone and business details",
        detail: "In Settings → General set the currency and timezone. In Settings → Business enter your business name, address, phone, email and tax registration numbers so they appear on documents and receipts.",
      },
      {
        title: "Open your online ordering page",
        detail: "When you have products and a store slug, your public ordering page is available at /order/{storeSlug}. The setup checklist links to it once products exist. Share that link or your QR menu with customers.",
      },
    ],
    tips: [
      "Use the left sidebar to move between sections. On small screens, open the menu button at the top-left.",
      "Use the search box (Ctrl+K) to jump to pages quickly.",
      "Use the \"?\" button in the status bar to view keyboard shortcuts.",
    ],
    links: [
      { label: "Open Executive Dashboard", href: "/dashboard/executive" },
      { label: "Open Settings", href: "/settings" },
    ],
  },
  {
    id: "products",
    group: "Catalogue & Stock",
    title: "Products, Barcodes & Selling Units",
    summary: "Create products, scan barcodes from your phone, configure SKU/ALU, selling units, variants, stock and pricing.",
    images: [
      {
        src: "/guide/products.png",
        alt: "Products page with the New Product form open",
        caption: "Products page: create a product, choose its type, scan or enter SKU/ALU and barcodes, and define selling units.",
      },
    ],
    steps: [
      {
        title: "Choose a product type",
        detail: "Open Products and click + Add Product. Pick the type that matches the item: Standard (physical product), Variant, Serialized, Kit/Assembly, Service, Raw Material or Digital/Voucher. The form adapts its fields to the type.",
      },
      {
        title: "Enter the basic details and prices",
        detail: "Enter the product name, category, brand, selling price and cost price. Add a description, tags, tax group or custom tax rate if needed. Raw materials can have a zero selling price if they are only used in recipes.",
      },
      {
        title: "Add SKU / ALU and barcode",
        detail: "Enter the SKU/ALU manually or tap the camera button beside SKU/ALU to scan a barcode with your phone and fill it automatically. Enter the product barcode manually or tap the camera button in the Barcode field. With a barcode entered, press Lookup to search the Global Catalog and pre-fill product details.",
      },
      {
        title: "Use mobile barcode scanning",
        detail: "Camera scanning works on phones and tablets. Allow camera permission when prompted. The scanner uses the rear camera; hold the barcode inside the frame. Camera access requires HTTPS in production (localhost works in development).",
      },
      {
        title: "Configure selling units",
        detail: "For physical products, use the Selling Units section to sell in different units (for example 1 Case = 24 pcs). Enter the unit name, scale (base units per unit), an optional custom price, and an optional unit barcode. Use the camera button to scan the unit barcode. Mark one unit as base and optionally set the POS default unit.",
      },
      {
        title: "Set stock and reorder settings",
        detail: "Enter opening stock if the product is stock-tracked. For weighted products, enable \"Sold by weight / volume\" and enter stock as a decimal. Set reorder level, target stock, minimum order quantity, order multiple and preferred supplier in Reorder Settings.",
      },
      {
        title: "Add variants when needed",
        detail: "For products with options, save the product first, then use the Variants button in the product list. Add each variant with name, SKU, barcode, price adjustment and stock. Variant SKU/barcodes also support mobile camera scan.",
      },
      {
        title: "Save and use bulk tools",
        detail: "Click Save. Use Import CSV to bring in many products, Export CSV to back them up, Bulk Price to update prices, Print Labels to print barcode labels, and Generate Barcodes / Generate SKUs for missing codes. Archived products can be viewed with Show Archived.",
      },
      {
        title: "Keep the catalogue tidy",
        detail: "Use Categories to group products for POS and reports. Use Global Catalog to browse reference information from the master catalogue. When adding a new product with a barcode not yet in the master catalogue, its descriptive details can be submitted for review.",
      },
    ],
    tips: [
      "Each barcode (product, variant and selling unit) must be unique within your store. BoliPOS checks for duplicate barcodes as you type.",
      "A selling unit barcode lets the cashier scan a case or box directly at POS and adds that unit with the correct quantity and price.",
      "Use decimal quantities for products sold by weight or volume (for example 0.25 kg or 200 g).",
    ],
    links: [
      { label: "Open Products", href: "/products" },
      { label: "Open Categories", href: "/categories" },
      { label: "Open Global Catalog", href: "/global-catalog" },
    ],
  },
  {
    id: "pos-views",
    group: "Selling",
    title: "Choosing Your POS View",
    summary: "Switch between the visual product-card grid and the fast invoice/table layout from Settings.",
    images: [
      {
        src: "/guide/pos-grid.png",
        alt: "POS product-card grid view with categories and current sale panel",
        caption: "Product cards view: visual product tiles, categories and the Current Sale panel.",
      },
      {
        src: "/guide/pos-invoice.png",
        alt: "POS invoice view with product search, bill table, totals and held-sale tabs",
        caption: "Invoice / table view: search-first billing, editable line table, totals, held-sale tabs and payment panel.",
      },
    ],
    steps: [
      {
        title: "Open POS View settings",
        detail: "Go to Settings from the sidebar, select POS in the Settings sidebar, and find POS View near the top.",
      },
      {
        title: "Choose Product cards (default)",
        detail: "Product cards shows the visual product grid with categories, product images/colours, stock badges and the Current Sale panel. This stays the default for all stores until changed.",
      },
      {
        title: "Choose Invoice / table view",
        detail: "Invoice / table view removes product cards and focuses on fast search-and-table billing. It works in Retail, Cafe and Restaurant POS.",
      },
      {
        title: "Save and open POS",
        detail: "Click Save Settings, then open POS from the sidebar. The selected view applies to the outlet you are using. You can switch back at any time.",
      },
    ],
    tips: [
      "Use Product cards when staff prefer tapping tiles or browsing categories.",
      "Use Invoice / table view for busy counters where staff type or scan codes and need held-sale tabs.",
    ],
    links: [
      { label: "Open POS Settings", href: "/settings" },
      { label: "Open POS", href: "/pos" },
    ],
  },
  {
    id: "pos-selling",
    group: "Selling",
    title: "Selling with Product Cards",
    summary: "Add products, choose selling units and variants, apply discounts, hold sales and complete checkout.",
    steps: [
      {
        title: "Find a product",
        detail: "Type a product name, SKU, barcode or category in the search bar and press Enter to add the best match, or tap a category pill and tap the product card.",
      },
      {
        title: "Choose a selling unit or variant",
        detail: "If a product has several selling units, tapping its card opens the unit selector (or use the card's unit action). Pick the unit such as piece, dozen or case. For variant products, pick the variant in the selector modal; for modifier products, choose required modifiers and add to cart.",
      },
      {
        title: "Adjust the cart",
        detail: "In the Current Sale panel use + / − to change quantity, tap the item to edit quantity or add an item note, and use the trash icon to remove a line. Weighted products accept decimal quantities.",
      },
      {
        title: "Add or select a customer",
        detail: "Search for an existing customer in the Current Sale panel. For walk-in customers you can leave it blank, or click the quick-add customer icon to create a customer with just a name and optional phone.",
      },
      {
        title: "Apply discounts and hold if needed",
        detail: "Use Discount to apply a percentage or fixed discount (subject to settings). Use Hold to park the current sale; resume it later from Held.",
      },
      {
        title: "Review and take payment",
        detail: "Click Review Order to open the checkout drawer. Choose Cash, Card, Bank Transfer or Customer Credit. For cash, enter amount tendered or use quick amounts / Exact; for credit, confirm the customer has sufficient remaining credit; for bank transfer, explain that proof will be uploaded after the sale.",
      },
      {
        title: "Confirm sale and print receipt",
        detail: "Click Confirm Sale. The payment verification modal appears with the receipt preview and Print Receipt button. Close the modal to start the next sale. Bank transfers appear under Pending Verification in Payments until proof is uploaded and verified.",
      },
    ],
    tips: [
      "Cash sales require an open register session. Open Register from the sidebar before taking cash payments.",
      "Offline sales are queued on the device and sync automatically when the connection returns.",
    ],
    links: [{ label: "Open POS", href: "/pos" }],
  },
  {
    id: "pos-invoice",
    group: "Selling",
    title: "Selling with Invoice / Table View",
    summary: "Use search-and-table billing, held-sale tabs, optional internal references and fast keyboard shortcuts.",
    steps: [
      {
        title: "Add products quickly",
        detail: "Type a product name, brand, SKU, ALU, barcode or unit barcode in the search box and press Enter, or tap a match in the dropdown. You can also tap Scan to use your phone camera.",
      },
      {
        title: "Edit the bill table",
        detail: "Each line shows Product, Qty, Unit Price and Total. Type a quantity directly; for multi-unit products choose the selling unit from the dropdown beside quantity. Edit the unit price if allowed and remove a line with the trash icon. Totals update live with Sub Total, Discount, Tax and Grand Total.",
      },
      {
        title: "Use held-sale tabs (New Sale / F2)",
        detail: "After adding products, click New Sale or press F2. The current bill is automatically put on hold and appears as a tab near the Total. Add another sale and repeat — tabs keep adding (for example #1 MVR 54.00, #2 MVR 43.20). Each tab shows the total of the items in that sale.",
      },
      {
        title: "Open or unhold a tab",
        detail: "Click a held-sale tab to unhold it and load its items back into the bill. If you already have items on screen, they are put on hold/updated first, so nothing is lost. Hover or focus a tab that has a reference to see the reference without opening it.",
      },
      {
        title: "Add an optional internal reference",
        detail: "In the Payment Method card, enter a Reference to identify the bill later — ideal for walk-in customers who do not want to share details, or to record a bank transfer reference. The reference is optional. It is never printed on receipts. For Bank Transfer sales it is shown in Sales History (and Payments) to help verify the transfer.",
      },
      {
        title: "Choose payment and finish",
        detail: "Pick Cash, Card, Bank Transfer, Credit or Mobile Wallet. For cash, enter Cash Received or press Alt+R to fill the exact total; Cash Balance shows change. For credit, select or quick-add a customer first. Click Save Bill or press Alt+S. Bank transfer sales become pending verification and can be verified from Payments after proof upload.",
      },
      {
        title: "Discard or hold manually",
        detail: "Use Discard Bill (F4) to throw away the current bill, or Hold Bill to park it as a tab without starting a new sale. Use the Held list to manage parked bills.",
      },
    ],
    tips: [
      "Shortcuts: F2 new sale, F4 discard, Esc focus product search, Alt+C customer search, Alt+R exact cash, Alt+S save bill, Alt+P print receipt (from completed sale), Alt+1–5 switch payment methods.",
      "Press ? in the status bar for the general shortcut list.",
      "The reference is internal only. It never appears on customer receipts; it is visible in Sales History for bank transfers.",
    ],
    links: [{ label: "Open POS", href: "/pos" }],
  },
  {
    id: "payments",
    group: "Selling",
    title: "Payments, Bank Transfers & Register",
    summary: "Handle cash, card, bank transfer, credit and mobile payments; verify transfers; manage register sessions.",
    steps: [
      {
        title: "Enable payment methods",
        detail: "Go to Settings → Payments and turn on the payment methods your counter accepts. The method list appears at checkout and in invoice view.",
      },
      {
        title: "Open the register for cash",
        detail: "Open Register from the sidebar and start a register session with an opening float. Cash sales are recorded against the session. Close the register at the end of shift to review expected cash and variance.",
      },
      {
        title: "Cash payments",
        detail: "Enter cash received or use Exact/quick amounts. The screen shows change due. Complete the sale and print the receipt.",
      },
      {
        title: "Bank transfer payments",
        detail: "Select Bank Transfer, optionally enter the transfer reference in invoice view, and save the bill. The sale appears under Pending Verification in Payments. Upload the customer's transfer proof there, then click Verify or Reject. The reference is shown beside the bank transfer in Sales History and Payments.",
      },
      {
        title: "Credit sales",
        detail: "Credit requires a customer. The sale increases the customer's outstanding balance. View and settle unpaid bills from Customers → customer profile → Bills / Settle bills.",
      },
      {
        title: "Refunds and voids",
        detail: "Open Payments to find completed sales. Use Refund for full or partial refunds (item quantities selectable) or Void to cancel a sale. These actions require the appropriate permissions and restore stock where applicable.",
      },
      {
        title: "Cash denominations",
        detail: "In Settings → Register you can configure cash drawer denominations used during register counts.",
      },
    ],
    tips: [
      "Every bank transfer sale has a verification status: pending, verified or rejected. Verify only after checking the bank statement/proof.",
      "Use receipt printing from the completed-sale modal or reprint any receipt from Sales History.",
    ],
    links: [
      { label: "Open Payments", href: "/payments" },
      { label: "Open Register", href: "/register-sessions" },
      { label: "Open Payment Settings", href: "/settings" },
    ],
  },
  {
    id: "sales-history",
    group: "Selling",
    title: "Sales History, Invoices, Quotes & Documents",
    summary: "Search transactions, print receipts, verify bank transfers, and manage invoices and quotes.",
    images: [
      {
        src: "/guide/sales.png",
        alt: "Sales History page with status filters and transaction cards",
        caption: "Sales History: filter by status, search by customer/user/note/reference, and open receipt or customer details.",
      },
    ],
    steps: [
      {
        title: "Find a sale",
        detail: "Open Sales History. Use the status chips (Completed, Pending, Held, Refunded, Pending Verification, All). Open More Filters to search by customer, user, note or bank transfer reference, filter by payment method and choose a date range.",
      },
      {
        title: "View items and details",
        detail: "Click Show items on a sale card to see product lines, quantities, prices, discount and tax. Totals are shown on the right. The cashier name and payment method are listed under the date.",
      },
      {
        title: "Reprint a receipt",
        detail: "Click Receipt on a sale card to generate and print the receipt. The receipt uses your business branding, receipt logo and configured receipt settings. Internal payment references are not printed.",
      },
      {
        title: "Open customer from sale",
        detail: "If the sale has a customer, click Customer to jump to their profile with bills, balance and timeline.",
      },
      {
        title: "Invoices and quotes",
        detail: "Use Invoices and Quotes in the sidebar to create and manage customer documents. Configure numbering prefixes, terms, public notes and display options in Settings → Documents. Use document show-logo and layout options to control printed/PDF appearance.",
      },
      {
        title: "Pending verification",
        detail: "Bank transfer sales wait in Pending Verification. Open Payments to view the transfer reference, upload proof and verify or reject the payment.",
      },
    ],
    tips: [
      "Search includes bank transfer references, so you can find a transfer using the reference from the bank statement.",
      "Voided and refunded sales stay in history for audit purposes.",
    ],
    links: [
      { label: "Open Sales History", href: "/sales" },
      { label: "Open Invoices", href: "/invoices" },
      { label: "Open Quotes", href: "/quotes" },
    ],
  },
  {
    id: "customers",
    group: "Customers & Growth",
    title: "Customers, Credit & Loyalty",
    summary: "Add customers, track credit bills, take payments, view timeline and statements, and manage loyalty.",
    images: [
      {
        src: "/guide/customers.png",
        alt: "Customer profile drawer showing account summary, tabs and settle bills",
        caption: "Customer profile: Details, Bills, Credit changes and Timeline, with Settle bills and Statement shortcuts.",
      },
    ],
    steps: [
      {
        title: "Add a customer",
        detail: "Open Customers and click + Add Customer. Fill name (required), phone, email, address, customer group, tax number, date of birth, credit limit, credit term days, loyalty points, tags and notes. Invalid email or negative numbers are flagged before saving.",
      },
      {
        title: "Quick-add from POS",
        detail: "In POS, use New Customer (invoice view) or the quick-add icon beside the customer search (product-card view). Enter a name and optional phone to create and select the customer immediately — ideal for walk-in customers who only want a simple record.",
      },
      {
        title: "Open the customer profile",
        detail: "Click a customer row or Open. The profile drawer shows outstanding balance, total spent, credit limit, credit term and price level. Tabs: Details (edit profile, loyalty and groups), Bills (search/filter unpaid/paid bills), Credit changes (credit history) and Timeline (sales, payments, loyalty entries).",
      },
      {
        title: "Settle bills",
        detail: "Click Settle bills on the profile or open the Bills tab. Select a bill or enter the amount to allocate; payments are allocated to unpaid bills oldest-first (FIFO). You can also record payments from the customer account section.",
      },
      {
        title: "Print a statement",
        detail: "Click Statement on the customer profile to generate a printable account statement with outstanding bills and transactions.",
      },
      {
        title: "Manage groups and loyalty",
        detail: "Create customer groups with discounts from Settings → Catalogue. Configure loyalty programs, tiers and points rules from Loyalty in the sidebar. Points are earned on eligible sales and can be redeemed in POS for customers.",
      },
      {
        title: "Use CRM",
        detail: "Open CRM to review customer insights, segments and follow-up opportunities. Export the customer list to CSV from Customers when needed.",
      },
    ],
    tips: [
      "A credit sale cannot be completed until a customer is selected.",
      "Credit limit warnings help staff avoid exceeding a customer's limit; the sale still records and appears in receivables.",
    ],
    links: [
      { label: "Open Customers", href: "/customers" },
      { label: "Open CRM", href: "/crm" },
      { label: "Open Loyalty", href: "/loyalty" },
    ],
  },
  {
    id: "inventory",
    group: "Catalogue & Stock",
    title: "Inventory, Stock & Outlet Transfers",
    summary: "Check stock levels, movements, counts, wastage, transfers, batches, expiry and integrity.",
    images: [
      {
        src: "/guide/inventory.png",
        alt: "Inventory page showing stock summary cards and tabs",
        caption: "Inventory: stock levels, low/out-of-stock filters, barcode search and tabs for transfers, counts, wastage and expiry.",
      },
    ],
    steps: [
      {
        title: "Review stock levels",
        detail: "Open Inventory. The Stock tab shows Total Items, Low Stock, Out of Stock and Stock Value (Cost). Use All / Low Stock / Out of Stock filters and search by name, SKU or barcode, or tap Scan to search with the camera.",
      },
      {
        title: "Adjust stock or transfer",
        detail: "Use the inventory actions to adjust stock with a reason and view the movement log. Use Transfers to move stock between outlets; outlet staff can request transfers via Outlet Requests for approval.",
      },
      {
        title: "Stock counts, batches and wastage",
        detail: "Use Stock Counts for physical counts, Wastage to record damaged/spoiled stock, Batches for batch numbers and expiry tracking, Expiring to see items nearing expiry, Movements for the full stock movement history and Forecast for projected stock needs.",
      },
      {
        title: "Stock alerts and integrity",
        detail: "Stock Alerts lists low/out-of-stock products. Inventory Integrity highlights mismatches or issues that need review.",
      },
      {
        title: "Recipes and production",
        detail: "For cafes and restaurants, Ingredients holds raw materials and recipes. Production lets you build/assemble items and deduct ingredients; selling a recipe product deducts ingredients automatically.",
      },
      {
        title: "Outlet stock",
        detail: "When using multiple outlets, each outlet keeps its own stock level. Use Outlet Requests and Transfers to balance stock between branches.",
      },
    ],
    tips: [
      "Products only appear in stock tracking if Track Stock is enabled on the product.",
      "Stock quantity for selling units is converted to base units using the unit scale.",
    ],
    links: [
      { label: "Open Inventory", href: "/inventory" },
      { label: "Open Transfers / Outlet Requests", href: "/inventory/outlet-requests" },
      { label: "Open Stock Alerts", href: "/stock-alerts" },
    ],
  },
  {
    id: "purchasing",
    group: "Catalogue & Stock",
    title: "Purchasing, Receiving & Supplier Invoices",
    summary: "Follow the complete purchasing flow: request → RFQ → purchase order → receiving → invoice → payment → returns and reconciliation.",
    images: [
      {
        src: "/guide/purchasing.png",
        alt: "Purchasing dashboard with purchase order, receiving, supplier invoice and shipment tabs",
        caption: "Purchasing, Shipments & Receiving dashboard: track quotations, POs, receipts, supplier invoices, payments and discrepancies.",
      },
    ],
    steps: [
      {
        title: "Create a purchase request",
        detail: "Open Purchase Requests and create a request with items, quantities, unit, notes and attachments. Requests can be sent to suppliers for quotation or converted once approved.",
      },
      {
        title: "Request quotes (RFQ) and compare",
        detail: "Open RFQs & Quotes to create an RFQ from a request or from scratch, invite suppliers and record their quotes. Compare prices, availability and supplier details while respecting quote confidentiality.",
      },
      {
        title: "Create a Purchase Order",
        detail: "From the accepted quote or directly from Purchasing → New Purchase Order, confirm supplier and items. Add delivery details such as island, delivery address, boat/vessel, contact numbers and package instructions. Submit/approve according to approval settings, then send to supplier.",
      },
      {
        title: "Arrange shipments",
        detail: "Open Purchasing → Shipments (or Create shipment on a PO) to record origin/destination harbour, vessel, loading date, arrival/collection dates, package counts, labels, notes and attachments. Update status as goods move from transit to harbour collection and inspection.",
      },
      {
        title: "Receive stock with the wizard",
        detail: "Click Receive Stock from Purchasing. Select the PO/shipment or choose Direct Receipt. For each line record accepted, damaged, missing and rejected quantities, inspection notes, batch/expiry where used, and unit cost. Match an existing product by name/SKU/barcode or create a new product inline (SKU/ALU and barcode support camera scan). Use purchase-unit conversion when receiving cases/cartons.",
      },
      {
        title: "Allocate landed costs and set prices",
        detail: "Enter invoice number/date, currency, subtotal, GST and additional expenses (freight, duty, transport, etc.). Choose allocation by value, quantity or manual. Set tax recoverable if applicable. The preview shows landed unit cost, new weighted-average cost, gross margin/markup and proposed selling price. Adjust selling price if needed and confirm.",
      },
      {
        title: "Process supplier invoices",
        detail: "Create or match the supplier invoice to the PO/receipt. Review subtotal/GST and approve or reject with reason. Approved invoices are used for payment tracking and outstanding balance visibility.",
      },
      {
        title: "Record supplier payments",
        detail: "Open Purchasing → Payments or click Record Payment on an invoice/PO. Enter amount, method, reference, date, optional notes and attach a payment slip. Partial payments are supported; the system derives paid amount and payment status.",
      },
      {
        title: "Returns, credit notes and discrepancies",
        detail: "Record supplier returns from a receipt, link them to credit notes and track resolution. Receive discrepancies (quantity/price/quality) are logged on the Discrepancies tab for follow-up and reconciliation.",
      },
      {
        title: "Supplier portal and analytics",
        detail: "Invite suppliers from Suppliers so they can log into the Supplier Portal to view orders, update delivery details, upload invoices and message your team. Use Replenishment for suggested orders and Supplier Analytics to review supplier performance.",
      },
    ],
    tips: [
      "Receiving updates stock using accepted quantities only; damaged, missing and rejected quantities are tracked separately.",
      "Weighted-average cost is updated when a receipt is confirmed, so future cost of goods and margins stay accurate.",
      "Receiving is idempotent: retrying the same confirmation does not create duplicate goods receipts.",
    ],
    links: [
      { label: "Open Purchasing", href: "/purchasing" },
      { label: "Open Purchase Requests", href: "/purchase-requests" },
      { label: "Open RFQs & Quotes", href: "/rfqs" },
      { label: "Open Suppliers", href: "/suppliers" },
    ],
  },
  {
    id: "operations",
    group: "Customers & Growth",
    title: "Tables, Kitchen, Reservations, QR Orders & Delivery",
    summary: "Run restaurant and cafe operations: floor layout, kitchen display, reservations, QR table ordering, delivery and waiters.",
    steps: [
      {
        title: "Set up tables and layout",
        detail: "Open Table Layout to create floors/sections and tables with seats and statuses. Tables move through available, occupied, cleaning and reserved states as orders are placed and paid.",
      },
      {
        title: "Manage operations and kitchen",
        detail: "Operations gives a live overview of tables, orders and service. Kitchen shows incoming kitchen orders with statuses (new, preparing, ready, served/cancelled), prep timers, stations and rush-hour insights. Configure prep minutes and station routing in Settings → Restaurant.",
      },
      {
        title: "Take reservations",
        detail: "Open Reservations to create and manage bookings, confirm/cancel/seat guests and view availability. Share your public booking page /book/{storeSlug} from Reservations so customers can reserve online.",
      },
      {
        title: "QR table ordering",
        detail: "In Table Layout, generate a QR link for a table (/menu/{storeSlug}/{tableHash}). Guests scan it to view the menu and place an order to that table. Incoming QR orders appear under QR Orders for acceptance into the kitchen.",
      },
      {
        title: "Delivery and online ordering",
        detail: "Open Delivery to manage delivery orders, drivers and statuses. Customers can also order from the public delivery page /order/{storeSlug}. Orders flow into your delivery list and can be processed through the kitchen/POS.",
      },
      {
        title: "Waiters",
        detail: "Open Waiters to add waiter profiles and link them to sales/tips for performance reporting.",
      },
    ],
    tips: [
      "Restaurant/cafe/table features depend on your business mode and enabled modules. Switch mode in Settings → General or enable the Kitchen/Delivery modules in Settings → Modules.",
    ],
    links: [
      { label: "Open Table Layout", href: "/tables" },
      { label: "Open Kitchen", href: "/kitchen" },
      { label: "Open Reservations", href: "/reservations" },
      { label: "Open Delivery", href: "/delivery" },
    ],
  },
  {
    id: "online-ordering",
    group: "Customers & Growth",
    title: "Online Ordering & Public Pages",
    summary: "Share your free online menu, delivery ordering page, QR menu and booking page with customers.",
    images: [
      {
        src: "/guide/online-order.png",
        alt: "Public delivery ordering page with category chips and product cards",
        caption: "Public ordering page: customers browse the menu, add items to the cart and place delivery orders.",
      },
    ],
    steps: [
      {
        title: "Know your store link",
        detail: "Your tenant slug is shown in your store URL. Public pages use it: delivery ordering at /order/{slug}, reservation booking at /book/{slug}, and table QR menus at /menu/{slug}/{tableHash}.",
      },
      {
        title: "Share the delivery page",
        detail: "Share /order/{slug} on social media or your website. Customers can search the menu, add items and submit a delivery order with name, phone and address. Orders appear in your Delivery/QR Orders sections.",
      },
      {
        title: "Share table QR menus",
        detail: "From Table Layout, copy or print a table's QR link. Guests scan with their phone to view the menu and place an order to the table; staff accept the order into the kitchen.",
      },
      {
        title: "Share reservation booking",
        detail: "From Reservations, copy the public booking link /book/{slug}. Guests choose date/time/party size and submit a booking; it appears in your Reservations list.",
      },
      {
        title: "Keep the public menu current",
        detail: "Public menus show your active products, categories and selling prices. Update products, categories and availability in Products/Categories so customers always see the latest menu.",
      },
    ],
    tips: [
      "The setup checklist's \"Take your store online\" task becomes complete once you have a store slug and products.",
      "Test the public link in a private browser window or on your phone before sharing.",
    ],
    links: [
      { label: "Open Executive Dashboard", href: "/dashboard/executive" },
      { label: "Open Delivery", href: "/delivery" },
      { label: "Open Reservations", href: "/reservations" },
    ],
  },
  {
    id: "analytics",
    group: "Customers & Growth",
    title: "Executive Dashboard & Analytics",
    summary: "Read your business performance, use date filters, selected-date analytics, breakdowns and detailed reports.",
    images: [
      {
        src: "/guide/analytics.png",
        alt: "Analytics Summary tab with custom date range, selected date and breakdown tabs",
        caption: "Analytics Summary: custom date range, selected date picker, revenue/cost/profit charts, performance trend and breakdown tabs.",
      },
    ],
    steps: [
      {
        title: "Use the Executive dashboard daily",
        detail: "Open Executive from the sidebar. Review today's greeting/date, Net Sales chart (Revenue / Count toggle), Today so far vs Yesterday / same weekday last week, setup checklist, risk watch, AI Executive Briefing and top products/customers/suppliers.",
      },
      {
        title: "Open Detailed Analytics",
        detail: "Click Detailed Analytics. In Cafe, Restaurant or Hybrid mode it opens Analytics; in Retail mode it opens Reports, which is available for every business mode. Reports include Overview, Sales, Products, Tax, Payment Methods, Cash Flow, Staff, GST and other tabs with export options.",
      },
      {
        title: "Filter Analytics by date",
        detail: "At the top of Analytics choose Today, Yesterday, 7 Days, 30 Days or Custom. For custom, set start and end dates and click Refresh. The selected range drives all tabs and trend charts.",
      },
      {
        title: "Use Summary tab and selected date",
        detail: "The Summary tab shows Revenue (Ex. Tax), Cost, Profit, Discounts, Tax Collected, Sales, Refunds, Voids, Average Sale and Gross Margin %. Pick a Selected date to view that day's breakdown (revenue, cost, profit, tax and sales) and hourly chart. Toggle Date range / Hourly and All / Selected day.",
      },
      {
        title: "Review breakdown tabs",
        detail: "Use Products, Brands, Categories, Suppliers, Customers, Payments and Inventory tabs to see revenue, cost, profit, margin and order counts. Inventory shows stock value, out-of-stock, low-stock and top stock-value items. Payment methods shows orders, revenue and average order per method.",
      },
      {
        title: "Explore other analytics tabs",
        detail: "Depending on your business mode and permissions, Analytics also includes Dashboard, AI Insights, Executive, Employees, Kitchen, Restaurant, Sales, Customers and Loyalty/Purchasing insights. Each tab follows the same date range filters.",
      },
      {
        title: "Review AI insights and risks",
        detail: "AI Executive Briefing highlights revenue trends, credit risks, stock-out risks, open purchase orders and delayed deliveries. Risk watch summarises receivables, inventory, purchasing and delivery health.",
      },
    ],
    tips: [
      "Analytics requires the can_view_reports permission. In Retail mode, use Reports for detailed analysis.",
      "If you change the date range and selected date together, give the page a moment to reload both range and selected-day data.",
    ],
    links: [
      { label: "Open Executive Dashboard", href: "/dashboard/executive" },
      { label: "Open Analytics", href: "/analytics" },
      { label: "Open Reports", href: "/reports" },
    ],
  },
  {
    id: "finance",
    group: "Finance & Admin",
    title: "Finance, Expenses, Accounting & Assets",
    summary: "Record expenses, review accounting, manage receivables, reconcile, and track fixed assets.",
    steps: [
      {
        title: "Record expenses",
        detail: "Open Expenses, add expense date, category, amount, GST and notes. Expenses are included in profit reports and accounting entries.",
      },
      {
        title: "Accounting and accounts receivable",
        detail: "Accounting (permission can_view_accounting) shows the chart of accounts and journal entries; sales, refunds, expenses and payments post automatically where configured. Accounts Receivable summarises outstanding balances and ageing by customer.",
      },
      {
        title: "Reconciliation",
        detail: "Open Reconciliation to match payments, bank transfers and cash records. Use it with Payments verification to keep receivable and payment records accurate.",
      },
      {
        title: "Fixed assets",
        detail: "Open Fixed Assets to add assets, assign MIRA asset classes and depreciation rates, set low-value thresholds and depreciation frequency in Settings → Assets, and run asset reports from Fixed Assets → Report.",
      },
      {
        title: "Reports",
        detail: "Open Reports for date-filtered sales, product performance, tax/GST, payment method, cash flow, staff, floor and kitchen reports. Export available reports to spreadsheet from the report pages.",
      },
      {
        title: "Register sessions",
        detail: "Open Register to start/close shifts, count denominations, record cash movements and review variance. Cash sales are linked to the open session.",
      },
    ],
    tips: [
      "Some finance pages require can_view_accounting or can_view_reports permissions.",
      "Keep the register open during trading for cash payments; close it at end of shift.",
    ],
    links: [
      { label: "Open Expenses", href: "/expenses" },
      { label: "Open Accounting", href: "/accounting" },
      { label: "Open Reports", href: "/reports" },
      { label: "Open Fixed Assets", href: "/fixed-assets" },
    ],
  },
  {
    id: "settings",
    group: "Finance & Admin",
    title: "Settings & Store Configuration",
    summary: "Use the Settings sidebar to configure business mode, POS, receipts, taxes, units, modules, roles, email and backups.",
    images: [
      {
        src: "/guide/settings.png",
        alt: "Settings page with grouped sidebar navigation and Business Mode cards",
        caption: "Settings uses a sidebar with grouped sections. Select a section, review the description, then click Save Settings.",
      },
    ],
    steps: [
      {
        title: "Navigate the Settings sidebar",
        detail: "Settings is grouped into Business (General, Business, POS, Restaurant, Payments, Register, Receipts, Documents), Catalogue & Tax (Catalogue, Taxes, Tax Groups, Units), Store Setup (Modules, Devices, Assets) and Team & Communication (Roles, Email). Use the sidebar to switch sections; on mobile use the Settings section dropdown.",
      },
      {
        title: "General & Business",
        detail: "General sets business mode, currency, timezone and regional defaults. Business sets name, address, phone, email, GST TIN and registration number shown on documents and receipts.",
      },
      {
        title: "POS & Restaurant",
        detail: "POS sets POS View (Product cards / Invoice table), default payment, tax calculation, max discount, rounding, require customer, quick cash buttons, printer and sales targets. Restaurant sets prep minutes, auto-route to station, booking opening/closing hours, grace times and default guest count.",
      },
      {
        title: "Payments, Register & Receipts",
        detail: "Payments enables methods. Register configures cash denominations. Receipts sets branding, logo upload, header, footer, paper size, colour, show prices, preview and data export.",
      },
      {
        title: "Documents, Taxes, Tax Groups & Units",
        detail: "Documents sets invoice/quote prefixes, next numbers, terms, public notes, footer and document display options (logo, watermark, amount in words, QR, tax breakdown). Taxes sets GST rate, inclusive pricing and recoverable GST. Tax Groups combine rates. Units manage measurement units used in product forms.",
      },
      {
        title: "Catalogue & Modules",
        detail: "Catalogue manages brands and customer groups with discounts. Modules enables/disables modules (POS, Inventory, Kitchen, Reservations, Accounting, Loyalty, Purchasing, Customers, Delivery, CustomerDisplay, AssetManagement) and configures Customer Display/Purchase Request options.",
      },
      {
        title: "Devices, Assets, Roles & Email",
        detail: "Devices manages printer/customer display devices. Assets sets asset prefix, next number, low-value threshold and depreciation frequency. Roles configures the permission matrix per role. Email configures SMTP or Mailgun sender details and sends test emails.",
      },
      {
        title: "Save your changes",
        detail: "Each section has Save Settings in the header and at the bottom. Some sub-sections (such as adding a unit or brand or sending a test email) save immediately with their own button. After saving settings, related pages refresh automatically.",
      },
    ],
    tips: [
      "The sidebar settings layout replaces horizontal tabs — look for the active section highlight on the left.",
      "Only users with can_manage_settings or can_manage_users can edit protected settings.",
    ],
    links: [{ label: "Open Settings", href: "/settings" }],
  },
  {
    id: "team",
    group: "Finance & Admin",
    title: "Team, Roles, Security, Audit & Billing",
    summary: "Invite staff, assign permissions, review audit logs, manage backups and billing.",
    steps: [
      {
        title: "Invite and manage users",
        detail: "Open Users to add staff with name, email, role and optional outlet assignment. Deactivate or edit users as needed.",
      },
      {
        title: "Configure role permissions",
        detail: "Go to Settings → Roles to see the permission matrix for roles such as administrator, manager, supervisor, cashier, accountant, inventory staff, waiter, kitchen staff and auditor. Toggle permissions such as refund, void, discount, edit price, view reports, adjust inventory, verify payments, manage users, manage settings and view accounting.",
      },
      {
        title: "Audit logs",
        detail: "Open Audit Logs to review important actions with user, time and details. Security Audit and Permissions Audit highlight access/configuration issues.",
      },
      {
        title: "Backups",
        detail: "Open Backups (requires can_manage_settings) to view backup status and download/restore database backups. Schedule regular backups for production.",
      },
      {
        title: "Billing & plan",
        detail: "Open Billing & Plan to view trial/subscription status, plan limits (outlets/users) and upgrade options. Platform admins manage tenants from the separate admin area.",
      },
      {
        title: "Email templates",
        detail: "Open Settings → Email Templates to customise system emails sent to customers and staff. SMTP/Mailgun configuration is in Settings → Email.",
      },
    ],
    tips: [
      "Follow the principle of least privilege: give cashiers only the permissions they need.",
      "Change default/admin passwords immediately and keep backups off-site.",
    ],
    links: [
      { label: "Open Users", href: "/users" },
      { label: "Open Audit Logs", href: "/audit-logs" },
      { label: "Open Billing", href: "/billing" },
    ],
  },
  {
    id: "offline",
    group: "Finance & Admin",
    title: "Offline Mode & Installing the App",
    summary: "Keep selling when the internet drops and install BoliPOS as an app on desktop or mobile.",
    steps: [
      {
        title: "Check connection status",
        detail: "The status bar shows Online/Offline and sync status (all synced or pending sync count). When offline, a banner reminds you that changes will sync when connected.",
      },
      {
        title: "Keep selling offline",
        detail: "Sales can still be queued on the device; they are stored locally and synced automatically when the connection returns. Product and customer data cached locally remains available.",
      },
      {
        title: "Install as an app (PWA)",
        detail: "In a supported browser, use the Install prompt (or browser Install app option) to add BoliPOS to your home screen/desktop. It opens like an app and works offline.",
      },
      {
        title: "If a page is offline",
        detail: "The Offline page explains that some features may be unavailable while sales can still be processed. Try again once back online.",
      },
    ],
    tips: [
      "Bank transfer verification and some admin actions need a connection because they check server state.",
    ],
  },
  {
    id: "shortcuts",
    group: "Finance & Admin",
    title: "Keyboard Shortcuts & Handy Tips",
    summary: "Work faster with keyboard shortcuts in POS and across the app.",
    steps: [
      {
        title: "Invoice / table POS shortcuts",
        detail: "F2 = New Sale (auto-holds current bill as a tab), F4 = Discard Bill, Esc = focus product search, Alt+C = focus customer search, Alt+R = fill exact cash received, Alt+S = Save Bill, Alt+P = Print Receipt (when receipt modal is open), Alt+1/2/3/4/5 = Cash / Card / Bank Transfer / Credit / Mobile Wallet.",
      },
      {
        title: "General app shortcuts",
        detail: "Ctrl+K opens the command palette/search. Press ? in the status bar (or via the \"?\" button) to open the keyboard shortcuts help. Esc closes modals, drawers and dropdowns.",
      },
      {
        title: "POS productivity tips",
        detail: "Use camera scan buttons beside barcode fields and in POS search to speed up adding products. Use held-sale tabs in invoice view for walk-in customers; put a reference on each bill so you can identify it on hover. Use quick customer add for customers who do not want to save full details.",
      },
    ],
  },
  {
    id: "troubleshooting",
    group: "Finance & Admin",
    title: "Troubleshooting & FAQ",
    summary: "Common questions and fixes for POS, barcodes, payments, analytics and login.",
    steps: [
      {
        title: "Cash sale says register must be open",
        detail: "Open Register from the sidebar and start a session with an opening float. Cash payments are only allowed when a register session is open for the outlet.",
      },
      {
        title: "Camera barcode scanner does not start",
        detail: "Allow camera permission for the site. Use HTTPS in production (or localhost in development). Close other apps using the camera. On desktop use a USB/Bluetooth scanner as a keyboard wedge or type the code manually.",
      },
      {
        title: "Barcode already used error",
        detail: "Barcodes must be unique across products, variants and selling units in your store. Press Lookup with the barcode to see the owner or enter a different code. Leading zeros are normalised when checking duplicates.",
      },
      {
        title: "Analytics shows unavailable",
        detail: "Analytics is limited to Cafe, Restaurant and Hybrid modes and needs can_view_reports. In Retail mode use Reports. Ask an administrator to check your business mode in Settings → General and your role permission in Settings → Roles.",
      },
      {
        title: "Bank transfer sale is not in Completed",
        detail: "Bank transfer sales start as Pending Verification. Open Payments → Pending Verification, upload proof, then click Verify. Use the internal reference to match the bank statement; it is shown in Sales History for bank transfers.",
      },
      {
        title: "A held-sale tab disappeared after closing",
        detail: "Held tabs are stored by the held-sale API and reload when POS opens. Click a held tab to unhold it; if you discard a held sale from the Held list it is deleted. Complete the sale to clear it from held tabs.",
      },
      {
        title: "Receipt does not show my business logo",
        detail: "Upload your business logo in Settings → Receipts → Branding. Receipt/invoice logos are your tenant logo, separate from the BoliPOS platform logo. Ensure Show Logo is enabled in Settings → Documents.",
      },
      {
        title: "Trial expired / upgrade message",
        detail: "The trial banner shows when the tenant trial has ended. Open Billing & Plan to upgrade; the banner can be dismissed temporarily from the top bar.",
      },
    ],
  },
];

export const GUIDE_CHANGELOG: { date: string; title: string; detail: string }[] = [
  {
    date: "1 Jan 2027",
    title: "Held-sale tabs and internal payment reference",
    detail: "Invoice/table POS New Sale (F2) now auto-holds the current bill as a tab showing its total. Click a tab to unhold it; hover a tab with a reference to preview it. Added optional internal payment reference in the Payment Method card (never printed on receipts; shown in Sales History and Payments for bank transfers).",
  },
  {
    date: "1 Jan 2027",
    title: "New BoliPOS logo",
    detail: "Updated the platform logo across the app sidebar, login/register/onboarding, public home page, supplier portal, PWA install prompt, app icons, favicon and email templates.",
  },
  {
    date: "1 Jan 2027",
    title: "Settings sidebar redesign",
    detail: "Settings now uses a grouped sidebar with section descriptions, icons, and Save Settings in the header and footer.",
  },
  {
    date: "31 Dec 2026",
    title: "Executive dashboard refresh",
    detail: "New executive layout with greeting, setup checklist, 30-day Net Sales chart, Today so far comparison vs yesterday/last week, This month summary and risk watch. Monthly and daily analytics now read outlet settings correctly.",
  },
  {
    date: "31 Dec 2026",
    title: "Analytics Summary and Payments breakdown",
    detail: "Added an Analytics Summary tab with custom date range, selected-day analytics, smooth comparison charts, Payments breakdown tab and inventory analysis.",
  },
  {
    date: "31 Dec 2026",
    title: "Customer profiles and quick-add",
    detail: "Enhanced customer profile drawer with Details, Bills, Credit changes and Timeline tabs, FIFO bill settlement, statements and quick-add from both POS views. Improved Add Customer form validation.",
  },
  {
    date: "31 Dec 2026",
    title: "Mobile barcode scanning for SKU/ALU and selling units",
    detail: "Added camera scan buttons for SKU/ALU, product barcode, selling unit barcodes, variant SKU/barcode and new products created during receiving.",
  },
  {
    date: "31 Dec 2026",
    title: "Invoice / table POS view",
    detail: "Added an alternate POS layout without product cards (Invoice / table view), selectable in Settings → POS. Supports search/scan, editable line table, totals, customer quick-add, payment method, cash received and shortcuts.",
  },
];
