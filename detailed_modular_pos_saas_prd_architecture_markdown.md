# Modular SaaS POS & Business Management Platform

# Product Requirements Document (PRD)

Version: 1.0
Prepared For: AI Development Team
Target Market: Maldives Retail, Cafe, Restaurant, Spa, Wholesale & Multi-Outlet Businesses

---

# 1. PROJECT OVERVIEW

## 1.1 Vision

Build a modern, modular, cloud-based SaaS Point of Sale and Business Management Platform capable of supporting:

- Retail shops
- Cafes
- Restaurants
- Bakeries
- Spas & salons
- Wholesale stores
- Resort outlets
- Multi-branch businesses

The platform must:

- Be fully responsive
- Support offline-first operation
- Be modular
- Allow enabling/disabling modules per tenant
- Support multiple business modes
- Work on desktop, tablet, and mobile
- Support real-time updates
- Support multiple payment methods common in Maldives
- Support customer credit accounts
- Support inventory and purchasing workflows
- Support role-based permissions

---

# 2. SYSTEM ARCHITECTURE

# 2.1 High-Level Architecture

```txt
Frontend (Next.js / React PWA)
    |
API Gateway
    |
Backend Services (Node.js / NestJS)
    |
PostgreSQL + Redis
    |
Realtime Gateway (WebSocket)
```

---

# 2.2 Core Platform Components

```txt
Core Platform
 ├── Authentication
 ├── Multi Tenant System
 ├── Role & Permissions
 ├── Subscription System
 ├── Notifications
 ├── Audit Logs
 ├── Reporting Engine
 ├── Settings Engine
 ├── Media/File Uploads
 └── Offline Sync Engine
```

---

# 2.3 Business Modes

Each tenant can select one or more business modes.

```txt
Business Modes
 ├── Retail Mode
 ├── Cafe Mode
 ├── Restaurant Mode
 ├── Spa Mode
 ├── Wholesale Mode
 └── Hybrid Mode
```

Business mode affects:

- POS UI
- Order workflow
- Inventory workflow
- Available modules
- Receipt templates
- Reports
- Table layouts
- Kitchen workflows
- Product display styles

---

# 3. MULTI-TENANT SYSTEM

# 3.1 Tenant Structure

Each business is isolated as a tenant.

```txt
Tenant
 ├── Subscription Plan
 ├── Modules
 ├── Outlets
 ├── Employees
 ├── Settings
 ├── Data Isolation
```

---

# 3.2 Outlet Structure

Each tenant can have multiple outlets.

Example:

```txt
Ocean Cafe
 ├── Hulhumale Branch
 ├── Male Branch
 └── Addu Branch
```

Each outlet has:

- Own inventory
- Own staff
- Own sales
- Own tables
- Own printers
- Own kitchen
- Own reports

---

# 4. MODULE SYSTEM

# 4.1 Modular Architecture

Modules must be independently enabled or disabled.

Example:

```txt
Tenant A
 ├── POS
 ├── Inventory
 ├── Accounting

Tenant B
 ├── POS
 ├── Tables
 ├── Kitchen Display
 ├── Reservations
```

---

# 4.2 Planned Modules

## Core Modules

- POS
- Inventory
- Customers
- Payments
- Reporting
- Employees

## Restaurant Modules

- Table Layout
- Kitchen Display System
- Reservations
- QR Ordering
- Split Billing

## Retail Modules

- Barcode Sales
- SKU Variants
- Batch Tracking
- Expiry Tracking

## Accounting Modules

- Receivables
- Payables
- Expenses
- Cash Flow
- Journal Entries

## CRM Modules

- Loyalty
- Customer Groups
- Promotions
- Wallets

## Operational Modules

- Purchasing
- Stock Receiving
- Transfers
- Wastage
- Production

---

# 5. USER ROLES & PERMISSIONS

# 5.1 User Roles

```txt
Administrator
Owner
Manager
Cashier
Waiter
Kitchen Staff
Inventory Staff
Accountant
Auditor
```

---

# 5.2 Permission Examples

```txt
Can Refund Sales
Can Void Bills
Can Edit Prices
Can Approve Discounts
Can Verify Transfers
Can Access Reports
Can Edit Inventory
Can Open Cash Drawer
Can Export Reports
Can Access Accounting
```

Permissions must be granular.

---

# 6. POS SYSTEM

# 6.1 Retail POS

Retail POS should support:

- Barcode scanning
- Fast checkout
- Keyboard shortcuts
- Touch support
- Multiple payment methods
- Receipt printing
- Discounts
- Product search
- Product categories
- Product variants
- Customer selection
- Credit sales
- Quick quantity adjustments
- Returns & refunds

---

# 6.2 Restaurant POS

Restaurant POS should support:

- Table selection
- Table status
- Waiter assignment
- Dine-in orders
- Takeaway orders
- Delivery orders
- Kitchen routing
- Modifiers
- Split billing
- Merge tables
- Transfer tables
- Hold orders
- Reopen orders
- Kitchen notes

---

# 6.3 Cafe POS

Cafe mode should prioritize:

- Fast visual ordering
- Large item cards
- Combo items
- Modifier selections
- Beverage customizations
- Quick payment flow

---

# 6.4 Spa POS

Future support:

- Service bookings
- Therapist assignment
- Room assignment
- Package sales
- Gift cards
- Session tracking

---

# 7. TABLE MANAGEMENT SYSTEM

# 7.1 Table Layout

Restaurant mode must support visual table layouts.

Features:

- Drag & drop tables
- Table grouping
- Table status colors
- Live updates
- Seat count
- Reservation status
- Occupied time tracking

---

# 7.2 Table Statuses

```txt
Available
Occupied
Reserved
Cleaning
Waiting Payment
Closed
```

---

# 7.3 Table Operations

```txt
Open Table
Transfer Table
Merge Tables
Split Table
Assign Waiter
Move Guests
Reopen Closed Table
```

---

# 8. KITCHEN DISPLAY SYSTEM (KDS)

# 8.1 Kitchen Workflow

Orders must automatically appear in kitchen screens.

Workflow:

```txt
Cashier Creates Order
    ↓
Kitchen Receives Ticket
    ↓
Kitchen Starts Preparing
    ↓
Kitchen Marks Ready
    ↓
Waiter Receives Notification
    ↓
Served
```

---

# 8.2 Kitchen Statuses

```txt
New
Preparing
Ready
Served
Delayed
Cancelled
```

---

# 9. PRODUCT MANAGEMENT

# 9.1 Product Types

```txt
Retail Product
Service Product
Restaurant Dish
Combo Product
Ingredient Item
Modifier Group
```

---

# 9.2 Product Fields

```txt
Name
SKU
Barcode
Category
Subcategory
Selling Price
Cost Price
Tax
Image
Description
Stock Tracking
Recipe Enabled
Variants
Modifiers
```

---

# 9.3 Product Variants

Examples:

```txt
T-Shirt
 ├── Small
 ├── Medium
 └── Large

Coffee
 ├── Small
 ├── Medium
 └── Large
```

---

# 10. MODIFIER SYSTEM

# 10.1 Restaurant Modifiers

Examples:

```txt
Burger
 ├── Extra Cheese
 ├── No Onion
 ├── Spicy
 └── Combo Upgrade
```

---

# 10.2 Retail Variants

Examples:

```txt
Color
Size
Material
```

---

# 11. INVENTORY MANAGEMENT

# 11.1 Inventory Core Features

```txt
Stock Receiving
Stock Adjustment
Stock Transfers
Wastage
Production
Stock Counts
Batch Tracking
Expiry Tracking
Low Stock Alerts
```

---

# 11.2 Inventory Workflow

```txt
Purchase Order
    ↓
Goods Received
    ↓
Stock Updated
    ↓
Available for Sale
    ↓
Deducted on Sales
```

---

# 11.3 Stock Adjustment Types

```txt
Damaged
Expired
Lost
Manual Correction
Production Usage
```

---

# 12. RECIPE & INGREDIENT SYSTEM

# 12.1 Recipe Structure

Restaurant items may use recipes.

Example:

```txt
Chicken Burger
 ├── Bun x1
 ├── Chicken Patty x1
 ├── Sauce 20g
 ├── Lettuce 15g
```

---

# 12.2 Recipe Logic

When product is sold:

```txt
POS Sale
    ↓
Recipe Triggered
    ↓
Ingredient Inventory Reduced
```

---

# 13. CUSTOMER MANAGEMENT

# 13.1 Customer Profiles

Fields:

```txt
Customer Name
Phone
Email
Address
Customer Group
Credit Limit
Outstanding Balance
Loyalty Points
Notes
```

---

# 13.2 Customer Groups

Examples:

```txt
Retail
VIP
Wholesale
Corporate
Staff
Resort Guest
```

Each group can have:

- Different credit limits
- Different discounts
- Different pricing
- Different loyalty rules

---

# 14. CUSTOMER CREDIT SYSTEM

# 14.1 Credit Features

```txt
Credit Limits
Outstanding Tracking
Payment History
Invoice Aging
Overdue Alerts
Partial Payments
Credit Blocking
```

---

# 14.2 Credit Workflow

```txt
Customer Selected
    ↓
Credit Checked
    ↓
Within Limit?
    ├── YES → Continue Sale
    └── NO → Require Approval
```

---

# 15. PAYMENT SYSTEM

# 15.1 Supported Payment Methods

```txt
Cash
Bank Transfer
Debit Card
Credit Card
Wallet
Split Payment
Customer Credit
```

---

# 15.2 Maldives Payment Workflow

Bank transfer verification must support:

- WhatsApp slips
- Telegram slips
- Viber slips
- Manual verification

---

# 15.3 Pending Verification Workflow

```txt
Customer Pays via Transfer
    ↓
Slip Uploaded
    ↓
Status = Pending Verification
    ↓
Manager Verifies
    ↓
Approved or Rejected
```

---

# 16. SALES WORKFLOW

# 16.1 Retail Sale Workflow

```txt
Scan Product
    ↓
Add to Cart
    ↓
Apply Discounts
    ↓
Select Customer
    ↓
Choose Payment
    ↓
Complete Sale
    ↓
Print Receipt
    ↓
Inventory Deducted
```

---

# 16.2 Restaurant Workflow

```txt
Open Table
    ↓
Add Items
    ↓
Send to Kitchen
    ↓
Kitchen Prepares
    ↓
Serve Customer
    ↓
Generate Bill
    ↓
Payment
    ↓
Close Table
```

---

# 17. DISCOUNT SYSTEM

# 17.1 Discount Types

```txt
Percentage
Fixed Amount
Buy X Get Y
Happy Hour
Customer Group Discount
Manual Discount
Coupon Discount
```

---

# 17.2 Discount Rules

Rules may depend on:

- Customer group
- Product category
- Time of day
- Outlet
- User permissions

---

# 18. RECEIPT SYSTEM

# 18.1 Receipt Types

```txt
Thermal Receipt
A4 Invoice
Kitchen Ticket
Credit Receipt
Refund Receipt
Quotation
Delivery Note
```

---

# 18.2 Receipt Customization

Each tenant can customize:

- Logo
- Footer
- QR codes
- Tax details
- Social links
- Business info

---

# 19. REPORTING SYSTEM

# 19.1 Sales Reports

```txt
Daily Sales
Cashier Sales
Outlet Sales
Category Sales
Top Selling Products
Hourly Sales
Payment Type Reports
Profit Reports
```

---

# 19.2 Inventory Reports

```txt
Stock Levels
Low Stock
Dead Stock
Expiry Reports
Stock Movement
Wastage Reports
Purchase Reports
```

---

# 19.3 Restaurant Reports

```txt
Table Turnover
Kitchen Delays
Best Dishes
Waiter Performance
Average Order Time
```

---

# 19.4 Accounting Reports

```txt
Receivables
Payables
Expenses
Profit & Loss
Cash Flow
Tax Reports
```

---

# 20. OFFLINE-FIRST ARCHITECTURE

# 20.1 Offline Requirements

System must continue working when internet is unavailable.

Offline features:

- Create sales
- Print receipts
- Open tables
- Process payments
- Access products
- Access customers

---

# 20.2 Offline Sync Workflow

```txt
Internet Lost
    ↓
Local Database Activated
    ↓
Transactions Stored Locally
    ↓
Internet Restored
    ↓
Background Sync
    ↓
Conflict Resolution
```

---

# 21. REALTIME FEATURES

# 21.1 Realtime Requirements

Use WebSocket for:

- Kitchen updates
- Table updates
- Stock updates
- Multi-terminal sync
- Notifications
- Live dashboards

---

# 22. NOTIFICATION SYSTEM

# 22.1 Notification Channels

```txt
In-App Notifications
WhatsApp
Telegram
Viber
Email
SMS
Push Notifications
```

---

# 22.2 Notification Examples

```txt
Low Stock Alerts
Pending Payment Alerts
Kitchen Delays
New Reservations
Sales Milestones
Subscription Reminders
```

---

# 23. QR ORDERING SYSTEM

# 23.1 QR Workflow

```txt
Customer Scans QR
    ↓
Menu Opens
    ↓
Customer Places Order
    ↓
Kitchen Receives Order
    ↓
Waiter Notification
```

---

# 24. LOYALTY SYSTEM

# 24.1 Loyalty Features

```txt
Points
Membership Levels
Wallets
Gift Cards
Rewards
Coupons
Birthday Offers
```

---

# 25. PURCHASING SYSTEM

# 25.1 Purchasing Workflow

```txt
Purchase Request
    ↓
Approval
    ↓
Purchase Order
    ↓
Supplier Delivery
    ↓
Goods Receiving
    ↓
Inventory Updated
```

---

# 25.2 Supplier Management

Fields:

```txt
Supplier Name
Contact
TIN
Payment Terms
Outstanding Balance
Purchase History
```

---

# 26. ACCOUNTING SYSTEM

# 26.1 Accounting Features

```txt
Chart of Accounts
Journal Entries
Expenses
Receivables
Payables
Cash Flow
Bank Reconciliation
Tax Reports
```

---

# 27. AUDIT LOGS

# 27.1 Audit Logging

Every action must be logged.

Examples:

```txt
Sale Created
Refund Issued
Stock Adjusted
Price Changed
Login Attempt
Permission Changed
```

---

# 27.2 Audit Fields

```txt
User
Timestamp
Action
Affected Record
Old Value
New Value
IP Address
```

---

# 28. SUBSCRIPTION & BILLING SYSTEM

# 28.1 SaaS Billing

Support:

```txt
Monthly Plans
Yearly Plans
Per Outlet Billing
Per Module Billing
Trial Accounts
```

---

# 28.2 Plan Restrictions

Examples:

```txt
Max Outlets
Max Employees
Enabled Modules
Storage Limits
API Limits
```

---

# 29. SECURITY

# 29.1 Security Requirements

```txt
JWT Authentication
Refresh Tokens
2FA Support
Encrypted Passwords
Tenant Isolation
Permission Enforcement
Secure File Uploads
Rate Limiting
```

---

# 30. API REQUIREMENTS

# 30.1 API Standards

```txt
REST API
JSON Responses
Pagination
Filtering
Sorting
Search
WebSocket Events
```

---

# 31. DATABASE DESIGN GUIDELINES

# 31.1 Core Entities

```txt
Tenant
Outlet
User
Role
Permission
Customer
Supplier
Product
Category
Inventory
Sale
SaleItem
Payment
Receipt
Table
KitchenOrder
PurchaseOrder
StockMovement
AuditLog
```

---

# 32. RECOMMENDED TECH STACK

# 32.1 Frontend

```txt
Next.js
React
Tailwind CSS
Shadcn UI
TanStack Query
Zustand
```

---

# 32.2 Backend

```txt
Node.js
NestJS
Prisma ORM
PostgreSQL
Redis
WebSockets
```

---

# 32.3 Infrastructure

```txt
Docker
Nginx
PM2
Cloudflare
S3 Storage
```

---

# 33. UI/UX REQUIREMENTS

# 33.1 UI Principles

- Responsive design
- Touch friendly
- Fast navigation
- Minimal clicks
- Large action buttons
- Dark/light mode
- Keyboard shortcuts
- Tablet optimized

---

# 33.2 Restaurant UI

Restaurant mode should use:

- Large product cards
- Table layout visualization
- Fast modifier popup
- Kitchen status indicators

---

# 33.3 Retail UI

Retail mode should use:

- Barcode-first workflow
- Compact product lists
- Fast checkout flow
- Keyboard optimized

---

# 34. PERFORMANCE REQUIREMENTS

# 34.1 Performance Targets

```txt
POS Loading < 2 seconds
Sale Completion < 1 second
Realtime Updates < 500ms
Offline Recovery Automatic
```

---

# 35. FUTURE FEATURES

# 35.1 Future Roadmap

```txt
AI Sales Insights
OCR Payment Verification
Inventory Forecasting
Mobile Apps
Delivery Integrations
Online Ordering
Accounting Integrations
Bank Integrations
Payroll System
HR Management
```

---

# 36. DEVELOPMENT PHASES

# Phase 1 - MVP

Core Features:

```txt
Authentication
Tenant System
POS
Products
Customers
Sales
Payments
Inventory Basic
Reports Basic
```

---

# Phase 2 - Restaurant Features

```txt
Tables
Kitchen Display
Modifiers
Split Billing
Reservations
```

---

# Phase 3 - Advanced Operations

```txt
Purchasing
Accounting
Production
Recipe Management
Loyalty
QR Ordering
```

---

# Phase 4 - Enterprise Features

```txt
AI Insights
Advanced Analytics
Mobile Apps
Third-party Integrations
```

---

# 37. AI DEVELOPER IMPLEMENTATION NOTES

# 37.1 Important Engineering Requirements

The platform must:

- Be modular from the beginning
- Avoid hardcoded business logic
- Use feature flags/modules
- Support tenant isolation
- Support realtime updates
- Support offline-first architecture
- Be mobile responsive
- Be scalable horizontally
- Use clean architecture principles

---

# 37.2 Backend Recommendations

Recommended architecture:

```txt
Controller Layer
Service Layer
Repository Layer
Domain Logic Layer
Event Layer
```

Use event-driven architecture for:

- Inventory updates
- Notifications
- Kitchen updates
- Reports
- Audit logs

---

# 37.3 Frontend Recommendations

Frontend should:

- Use reusable components
- Use responsive layouts
- Support touch devices
- Support offline caching
- Use optimistic UI updates
- Support keyboard shortcuts

---

# 37.4 Database Recommendations

Must support:

- Soft deletes
- Audit tracking
- Multi-tenant indexing
- High transaction volume
- Historical reports

---

# 38. CONCLUSION

This project is not simply a POS.

It is a modular business operating platform capable of supporting:

- Retail
- Hospitality
- Service businesses
- Multi-branch operations
- Accounting workflows
- Inventory operations
- Customer relationship management

The architecture must prioritize:

- Flexibility
- Scalability
- Offline capability
- Realtime updates
- Multi-business adaptability
- Modular growth
- Tenant isolation
- Maldives-specific operational workflows

