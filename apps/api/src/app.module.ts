import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { PrismaModule } from "./common/prisma.module";
import { RealtimeModule } from "./common/realtime.module";
import { RolesGuard } from "./common/roles.guard";
import { AuthModule } from "./modules/auth/auth.module";
import { ProductsModule } from "./modules/products/products.module";
import { CustomersModule } from "./modules/customers/customers.module";
import { SalesModule } from "./modules/sales/sales.module";
import { TablesModule } from "./modules/tables/tables.module";
import { KitchenModule } from "./modules/kitchen/kitchen.module";
import { ModifiersModule } from "./modules/modifiers/modifiers.module";
import { ReservationsModule } from "./modules/reservations/reservations.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { SuppliersModule } from "./modules/suppliers/suppliers.module";
import { PurchasingModule } from "./modules/purchasing/purchasing.module";
import { IngredientsModule } from "./modules/ingredients/ingredients.module";
import { RecipesModule } from "./modules/recipes/recipes.module";
import { CategoriesModule } from "./modules/categories/categories.module";
import { PublicModule } from "./modules/public/public.module";
import { LoyaltyModule } from "./modules/loyalty/loyalty.module";
import { AccountingModule } from "./modules/accounting/accounting.module";
import { CatalogueModule } from "./modules/catalogue/catalogue.module";
import { InvoicesModule } from "./modules/invoices/invoices.module";
import { ExpensesModule } from "./modules/expenses/expenses.module";
import { QuotesModule } from "./modules/quotes/quotes.module";
import { MasterProductsModule } from "./modules/master-products/master-products.module";
import { SettingsModule } from "./modules/settings/settings.module";
import { OutletsModule } from "./modules/outlets/outlets.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { RegisterModule } from "./modules/register/register.module";
import { QrOrdersModule } from "./modules/qr-orders/qr-orders.module";
import { DeliveryModule } from "./modules/delivery/delivery.module";
import { WaitersModule } from "./modules/waiters/waiters.module";
import { WaitlistModule } from "./modules/waitlist/waitlist.module";
import { AuditLogsModule } from "./modules/audit-logs/audit-logs.module";
import { CustomerDisplayModule } from "./modules/customer-display/customer-display.module";
import { FixedAssetsModule } from "./modules/fixed-assets/fixed-assets.module";
import { PurchaseRequestsModule } from "./modules/purchase-requests/purchase-requests.module";
import { PlatformModule } from "./modules/platform/platform.module";
import { EmployeesModule } from "./modules/employees/employees.module";
import { AnalyticsModule } from "./modules/analytics/analytics.module";
import { ProductionModule } from "./modules/production/production.module";
import { AiInsightsModule } from "./modules/ai-insights/ai-insights.module";
import { SupplierPortalModule } from "./modules/supplier-portal/supplier-portal.module";
import { RfqModule } from "./modules/rfq/rfq.module";
import { ReplenishmentModule } from "./modules/replenishment/replenishment.module";
import { OutletRequestsModule } from "./modules/outlet-requests/outlet-requests.module";
import { AccountsReceivableModule } from "./modules/accounts-receivable/accounts-receivable.module";
import { ReconciliationModule } from "./modules/reconciliation/reconciliation.module";
import { InventoryIntegrityModule } from "./modules/inventory-integrity/inventory-integrity.module";
import { SecurityAuditModule } from "./modules/security-audit/security-audit.module";
import { SystemBackupModule } from "./modules/system-backup/system-backup.module";
import { OnboardingModule } from "./modules/onboarding/onboarding.module";
import { BillingModule } from "./modules/billing/billing.module";
import { DemoTenantsModule } from "./modules/demo-tenants/demo-tenants.module";
import { EmailTemplatesModule } from "./modules/email-templates/email-templates.module";
import { ExecutiveDashboardModule } from "./modules/executive-dashboard/executive-dashboard.module";
import { SystemOperationsModule } from "./modules/system-operations/system-operations.module";
import { SiteModule } from "./modules/site/site.module";
@Module({
  imports: [
    PrismaModule,
    RealtimeModule,
    AuthModule,
    ProductsModule,
    CustomersModule,
    SalesModule,
    TablesModule,
    KitchenModule,
    ModifiersModule,
    ReservationsModule,
    InventoryModule,
    SuppliersModule,
    PurchasingModule,
    IngredientsModule,
    RecipesModule,
    ProductionModule,
    AiInsightsModule,
    CategoriesModule,
    PublicModule,
    LoyaltyModule,
    AccountingModule,
    SettingsModule,
    MasterProductsModule,
    CatalogueModule,
    InvoicesModule,
    QuotesModule,
    ExpensesModule,
    OutletsModule,
    NotificationsModule,
    RegisterModule,
    QrOrdersModule,
    DeliveryModule,
    WaitersModule,
    WaitlistModule,
    AuditLogsModule,
    CustomerDisplayModule,
    FixedAssetsModule,
    PurchaseRequestsModule,
    PlatformModule,
    EmployeesModule,
    AnalyticsModule,
    SupplierPortalModule,
    RfqModule,
    ReplenishmentModule,
    OutletRequestsModule,
    AccountsReceivableModule,
    ReconciliationModule,
    InventoryIntegrityModule,
    SecurityAuditModule,
    SystemBackupModule,
    OnboardingModule,
    BillingModule,
    DemoTenantsModule,
    EmailTemplatesModule,
    ExecutiveDashboardModule,
    SystemOperationsModule,
    SiteModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
