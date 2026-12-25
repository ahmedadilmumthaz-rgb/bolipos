# Multi-Tenant User Access

## Motivation
Chain store owners with multiple locations need one login to access all stores. Different locations may have different pricing (e.g., transport costs).

## Current Architecture
User -> Tenant (one-to-one). Login: email+password -> JWT. A user cannot access a different tenant.

## Target Architecture
User <-> TenantUser -> Tenant (many-to-many). Login: email+password+storeSlug -> JWT for that tenant.

## Schema Changes
- Add TenantUser junction (tenantId, userId, role)
- Remove tenantId from User (add defaultTenantId String?)
- Add ProductPricing override (productId, tenantId, price)

## Auth Changes
- Login without storeSlug: return store list
- Login with storeSlug: return JWT for that tenant
- Registration: create Tenant + TenantUser
- Store switcher in header

## Migration
1. Add TenantUser, seed from existing data
2. Deploy per-store pricing
3. Add store switcher frontend

## Effort
~6-8 days total
