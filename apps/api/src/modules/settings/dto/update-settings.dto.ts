import { IsOptional, IsString, IsNumber, IsBoolean, IsIn } from "class-validator";

export class UpdateSettingsDto {
  @IsOptional() @IsString() businessMode?: string;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsNumber() defaultTaxRate?: number;
  @IsOptional() @IsString() timezone?: string;
  @IsOptional() @IsString() defaultPaymentMethod?: string;
  @IsOptional() @IsString() receiptHeader?: string;
  @IsOptional() @IsString() receiptFooter?: string;
  @IsOptional() @IsBoolean() receiptShowPrices?: boolean;
  @IsOptional() @IsString() receiptPaperSize?: string;
  @IsOptional() @IsString() receiptColor?: string;
  @IsOptional() @IsString() businessName?: string;
  @IsOptional() @IsString() businessAddress?: string;
  @IsOptional() @IsString() businessPhone?: string;
  @IsOptional() @IsString() businessEmail?: string;
  @IsOptional() @IsString() businessRegNo?: string;
  @IsOptional() @IsString() denominations?: string;
  // Payments
  @IsOptional() @IsString() enabledPaymentMethods?: string;
  // Modules
  @IsOptional() @IsString() enabledModules?: string;
  // POS
  @IsOptional() @IsString() taxCalculationMode?: string;
  @IsOptional() @IsNumber() maxDiscountPercent?: number;
  @IsOptional() @IsString() roundingMode?: string;
  @IsOptional() @IsBoolean() requireCustomer?: boolean;
  @IsOptional() @IsString() quickCashAmounts?: string;
  // Taxes
  @IsOptional() @IsBoolean() taxInclusivePricing?: boolean;
  @IsOptional() @IsBoolean() gstRecoverable?: boolean;
  @IsOptional() @IsIn(["grid", "invoice"]) posView?: string;
  // POS extras (frontend form)
  @IsOptional() @IsString() defaultPrinter?: string;
  @IsOptional() @IsString() taxName?: string;
  @IsOptional() @IsNumber() gstRate?: number;
  @IsOptional() @IsString() gstRegNo?: string;
  @IsOptional() @IsNumber() reservationBufferMin?: number;
  @IsOptional() @IsNumber() noShowGraceMin?: number;
  @IsOptional() @IsNumber() defaultGuestCount?: number;
  // Documents
  @IsOptional() @IsString() invoicePrefix?: string;
  @IsOptional() @IsNumber() invoiceNextNumber?: number;
  @IsOptional() @IsString() quotePrefix?: string;
  @IsOptional() @IsNumber() quoteNextNumber?: number;
  @IsOptional() @IsString() defaultTerms?: string;
  @IsOptional() @IsString() publicNotes?: string;
  @IsOptional() @IsBoolean() documentShowLogo?: boolean;
  @IsOptional() @IsBoolean() documentShowWatermark?: boolean;
  @IsOptional() @IsBoolean() documentShowAmountWords?: boolean;
  @IsOptional() @IsBoolean() documentShowQR?: boolean;
  @IsOptional() @IsBoolean() documentShowTaxBreakdown?: boolean;
  @IsOptional() @IsString() documentFooter?: string;
  @IsOptional() @IsString() receiptLogo?: string;
  @IsOptional() @IsString() expenseBudgets?: string;
  @IsOptional() @IsString() salesTargets?: string;
  @IsOptional() @IsBoolean() displayEnabled?: boolean;
  @IsOptional() @IsNumber() expiryAlertDays?: number;
  @IsOptional() @IsString() assetPrefix?: string;
  @IsOptional() @IsNumber() assetNextNumber?: number;
  @IsOptional() @IsNumber() lowValueThreshold?: number;
  @IsOptional() @IsString() defaultDeprFrequency?: string;
  // Purchasing
  @IsOptional() @IsString() prPrefix?: string;
  @IsOptional() @IsNumber() prNextNumber?: number;
  @IsOptional() @IsBoolean() autoCreatePR?: boolean;
  @IsOptional() @IsString() defaultPackageLabel?: string;
  @IsOptional() @IsString() defaultPackageInstructions?: string;
  @IsOptional() @IsBoolean() poRequireApproval?: boolean;
  @IsOptional() @IsNumber() poApprovalThreshold?: number;
  // Restaurant
  @IsOptional() @IsNumber() defaultPrepMinutes?: number;
  @IsOptional() @IsBoolean() autoRouteToStation?: boolean;
  // Booking Engine
  @IsOptional() @IsString() openingHour?: string;
  @IsOptional() @IsString() closingHour?: string;
  // Roles & Permissions
  @IsOptional() @IsString() rolePermissions?: string;
  // Email / SMTP
  @IsOptional() @IsString() smtpHost?: string;
  @IsOptional() @IsNumber() smtpPort?: number;
  @IsOptional() @IsString() smtpUser?: string;
  @IsOptional() @IsString() smtpPass?: string;
  @IsOptional() @IsString() smtpFrom?: string;
  // Email / Mailgun
  @IsOptional() @IsIn(["mailgun", "smtp"]) mailProvider?: string;
  @IsOptional() @IsString() mailgunDomain?: string;
  @IsOptional() @IsString() mailgunApiKey?: string;
  @IsOptional() @IsString() mailgunFrom?: string;
  // Explicit credential removal
  @IsOptional() @IsBoolean() clearSmtpCredentials?: boolean;
  @IsOptional() @IsBoolean() clearMailgunCredentials?: boolean;
}
