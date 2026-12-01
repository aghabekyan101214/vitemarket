/**
 * Friendly aliases over the generated OpenAPI types (`schema.ts`). Never hand-write DTOs:
 * run `npm run gen:types` after a backend change.
 */
import type { components } from "./schema";

type S = components["schemas"];

export type Me = S["MeOut"];
export type Role = Me["role"];
export type Website = S["WebsiteOut"];
export type WebsiteStats = S["WebsiteStats"];
export type WebsiteCreate = S["WebsiteCreate"];
export type WebsiteUpdate = S["WebsiteUpdate"];
export type Domain = S["DomainOut"];
export type PublishJob = S["PublishJobOut"];
export type Product = S["ProductOut"];
export type ProductListItem = S["ProductListItem"];
export type ProductPage = S["ProductPage"];
export type ProductCreate = S["ProductCreate"];
export type Translation = S["TranslationOut"];
export type TranslationIn = S["TranslationIn"];
export type SpecItem = S["SpecItem"];
export type Assignment = S["AssignmentOut"];
export type ProductImage = S["ImageOut"];
export type User = S["UserOut"];
export type Theme = S["ThemeOut"];
export type ThemeTokens = S["ThemeTokens"];
export type ContentSummary = S["ContentSummary"];
export type Content = S["ContentOut"];
export type ContentBlock = Content["blocks"][number];
export type AuditEntry = S["AuditEntryOut"];
export type HeroBlock = S["HeroBlock"];
export type TextBlock = S["TextBlock"];
export type FeatureListBlock = S["FeatureListBlock"];
export type FeaturedProductsBlock = S["FeaturedProductsBlock"];
export type CtaBlock = S["CtaBlock"];
export type SeoEntry = S["SeoOut"];
export type SeoFields = S["SeoFields"];
