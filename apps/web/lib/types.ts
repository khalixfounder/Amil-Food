import type { Availability, I18n, Lang } from '@amil/shared';
export type { Availability, I18n, Lang };
export type Product = {
  id: string; slug: string; sku: string; name: I18n; trade_name: string | null; e_code: string | null; source: string | null; summary: I18n; description: I18n; seo: { title?: I18n; description?: I18n };
  industries: string[]; problems: string[]; swelling: 'hot' | 'cold' | 'none'; acid: number; heat: number; frost: number; facts: { um?: [number, number]; gel?: [number, number]; amylose?: string }; photo: string | null; category: string; category_name: I18n;
  dosage: I18n; storage: I18n; shelf_months: number | null; min_order: string; bag_kg: string; popular: boolean; updated_at: string; stock: Availability; price: string | null; list_price: string | null;
};
export type Unit = { unit: string; factor: string; gross_factor: string | null };
export type ProductFull = Product & { units: Unit[]; eta: string | null; docs: { kind: string; title: string; url: string }[] };
export type Config = { phone: string; phone2: string; telegram: string; address: I18n; demo: boolean; guestPrice: 'from' | 'exact' | 'hidden'; delivery: { fee: number; freeFrom: number }; content: Record<string, I18n>; categories: { slug: string; name: I18n; n: number }[] };
