import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AdminService, AdminProduct, CreateProductPayload } from '../services/admin.service';
import { CATEGORY_GROUPS, CATEGORY_ORDER, taxonomyLabelKey } from '../../products/product-catalog';

interface MediaEntry {
  mediaType: 'image' | 'audio' | 'video';
  url: string;
  altText: string;
  isPrimary: boolean;
  uploading?: boolean;
}

interface TranslationEntry {
  language: string;
  title: string;
  description: string;
  shortDescription: string;
  /** Admin-editable "What's included" lines for this language (stored in product.metadata.includes). */
  includes: string[];
}

@Component({
  selector: 'app-product-form',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule],
  templateUrl: './product-form.html',
  styleUrl: './product-form.css'
})
export class ProductFormComponent implements OnInit {
  isEdit = false;
  productId = '';
  loading = false;
  saving = false;
  error = '';
  successMessage = '';

  // Product fields
  sku = '';
  slug = '';
  categorySlug = '';
  typeSlug = '';
  chakra = '';
  price: number | null = null;
  originalPrice: number | null = null;
  stockQuantity: number | null = 0;
  weightKg: number | null = null;
  diameterCm: number | null = null;
  featured = false;
  isActive = true;

  // Translations
  translations: TranslationEntry[] = [
    { language: 'en', title: '', description: '', shortDescription: '', includes: [] },
    { language: 'fr', title: '', description: '', shortDescription: '', includes: [] }
  ];

  // Media
  mediaEntries: MediaEntry[] = [];

  // Raw product metadata (jsonb) preserved across edits so admin-managed extras
  // (e.g. seeded sNo/note) survive. "What's included" is merged into metadata.includes on save.
  private metadata: Record<string, any> | null = null;

  // Reference data — the taxonomy comes from products/product-catalog.ts
  categories: string[] = [...CATEGORY_ORDER];
  categoryGroups = CATEGORY_GROUPS;
  availableTypes: string[] = [];

  chakras = [
    { value: '', label: 'None' },
    { value: 'root', label: 'Root' },
    { value: 'sacral', label: 'Sacral' },
    { value: 'solar', label: 'Solar Plexus' },
    { value: 'heart', label: 'Heart' },
    { value: 'throat', label: 'Throat' },
    { value: 'third', label: 'Third Eye' },
    { value: 'crown', label: 'Crown' }
  ];

  languages = [
    { code: 'en', label: 'English' },
    { code: 'fr', label: 'Français' }
  ];

  constructor(
    private adminService: AdminService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.productId = this.route.snapshot.paramMap.get('id') || '';
    this.isEdit = !!this.productId;

    if (this.isEdit) {
      this.loadProduct();
    }
  }

  private loadProduct(): void {
    this.loading = true;
    this.adminService.getProduct(this.productId).subscribe({
      next: (product: AdminProduct) => {
        this.populateForm(product);
        this.loading = false;
      },
      error: (err) => {
        this.error = 'Failed to load product.';
        this.loading = false;
        console.error(err);
      }
    });
  }

  private populateForm(p: AdminProduct): void {
    this.sku = p.sku;
    this.slug = p.slug;
    this.categorySlug = p.categorySlug;
    this.typeSlug = p.typeSlug;
    this.chakra = p.chakra || '';
    this.price = p.price;
    this.originalPrice = p.originalPrice;
    this.stockQuantity = p.stockQuantity;
    this.weightKg = p.weightKg;
    this.diameterCm = p.diameterCm;
    this.featured = p.featured;
    this.isActive = p.isActive;
    this.metadata = p.metadata ?? null;

    // Update available types for the selected category, keeping the stored type even if it
    // predates the current taxonomy — so loading a legacy product never silently retags it.
    this.onCategoryChange(true);

    // Per-language "What's included" lines live in metadata.includes = { en: [], fr: [] }.
    const includesByLang: Record<string, string[]> = this.metadata?.['includes'] || {};

    // Populate translations
    if (p.translations?.length) {
      this.translations = p.translations.map(t => ({
        language: t.language,
        title: t.title,
        description: t.description || '',
        shortDescription: t.shortDescription || '',
        includes: Array.isArray(includesByLang[t.language]) ? [...includesByLang[t.language]] : []
      }));
    }

    // Populate media
    if (p.media?.length) {
      this.mediaEntries = p.media.map(m => ({
        mediaType: m.mediaType as 'image' | 'audio' | 'video',
        url: m.url,
        altText: m.altText || '',
        isPrimary: m.isPrimary
      }));
    }
  }

  /**
   * Refresh the type options for the selected category.
   * @param preserveExistingType keep the current `typeSlug` even when it is not part of the
   *   category (used when loading a product saved under the previous taxonomy); the stale
   *   value is appended to the options so it stays visible and the admin can retag it.
   */
  onCategoryChange(preserveExistingType = false): void {
    const types = this.categoryGroups[this.categorySlug] || [];

    if (preserveExistingType && this.typeSlug && !types.includes(this.typeSlug)) {
      this.availableTypes = [...types, this.typeSlug];
      return;
    }

    this.availableTypes = types;
    if (!this.availableTypes.includes(this.typeSlug)) {
      this.typeSlug = this.availableTypes[0] || '';
    }
  }

  generateSlug(): void {
    const primaryTitle = this.translations[0]?.title || '';
    this.slug = primaryTitle
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim();
  }

  // ─── Translation management ─────────────────────────────

  addTranslation(): void {
    const usedLangs = new Set(this.translations.map(t => t.language));
    const available = this.languages.find(l => !usedLangs.has(l.code));
    if (available) {
      this.translations.push({
        language: available.code,
        title: '',
        description: '',
        shortDescription: '',
        includes: []
      });
    }
  }

  removeTranslation(index: number): void {
    if (this.translations.length > 1) {
      this.translations.splice(index, 1);
    }
  }

  getLanguageLabel(code: string): string {
    return this.languages.find(l => l.code === code)?.label || code;
  }

  // ─── "What's included" management (per language) ────────

  addIncludeItem(t: TranslationEntry): void {
    t.includes.push('');
  }

  removeIncludeItem(t: TranslationEntry, index: number): void {
    t.includes.splice(index, 1);
  }

  /** Stable identity for *ngFor over primitive-string arrays so inputs keep focus while typing. */
  trackByIndex(index: number): number {
    return index;
  }

  // ─── Media management ───────────────────────────────────

  addMedia(): void {
    this.mediaEntries.push({
      mediaType: 'image',
      url: '',
      altText: '',
      isPrimary: this.mediaEntries.length === 0
    });
  }

  removeMedia(index: number): void {
    const wasPrimary = this.mediaEntries[index].isPrimary;
    this.mediaEntries.splice(index, 1);
    if (wasPrimary && this.mediaEntries.length > 0) {
      this.mediaEntries[0].isPrimary = true;
    }
  }

  setPrimaryMedia(index: number): void {
    this.mediaEntries.forEach((m, i) => m.isPrimary = i === index);
  }

  /**
   * Upload a chosen file to storage (S3 in prod / local in dev) and set the media
   * entry's URL + type from the response. The actual storage backend is decided
   * server-side, so this stays the same regardless of provider.
   */
  onMediaFileSelected(event: Event, index: number): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.error = '';
    this.mediaEntries[index].uploading = true;

    this.adminService.uploadMedia(file).subscribe({
      next: (res) => {
        this.mediaEntries[index].url = res.url;
        this.mediaEntries[index].mediaType = res.mediaType;
        this.mediaEntries[index].uploading = false;
        input.value = ''; // allow re-selecting the same file
      },
      error: (err) => {
        this.error = err.error?.message || 'File upload failed.';
        this.mediaEntries[index].uploading = false;
        input.value = '';
      }
    });
  }

  // ─── Submit ─────────────────────────────────────────────

  onSubmit(): void {
    this.error = '';
    this.successMessage = '';

    if (!this.validateForm()) return;

    this.saving = true;

    const payload: CreateProductPayload = {
      sku: this.sku.trim(),
      slug: this.slug.trim(),
      categorySlug: this.categorySlug,
      typeSlug: this.typeSlug,
      chakra: this.chakra || undefined,
      price: this.price!,
      originalPrice: this.originalPrice || undefined,
      stockQuantity: this.stockQuantity || 0,
      weightKg: this.weightKg || undefined,
      diameterCm: this.diameterCm || undefined,
      featured: this.featured,
      isActive: this.isActive,
      metadata: this.buildMetadata(),
      translations: this.translations.filter(t => t.title.trim()).map(t => ({
        language: t.language,
        title: t.title,
        description: t.description,
        shortDescription: t.shortDescription
      })),
      media: this.mediaEntries.filter(m => m.url.trim()).map((m, i) => ({
        mediaType: m.mediaType,
        url: m.url.trim(),
        altText: m.altText?.trim(),
        displayOrder: i + 1,
        isPrimary: m.isPrimary
      }))
    };

    if (this.isEdit) {
      this.adminService.updateProduct(this.productId, payload).subscribe({
        next: () => {
          this.successMessage = 'Product updated successfully!';
          this.saving = false;
          setTimeout(() => this.router.navigate(['/admin/products']), 1500);
        },
        error: (err) => {
          this.error = err.error?.message || 'Failed to update product.';
          this.saving = false;
        }
      });
    } else {
      this.adminService.createProduct(payload).subscribe({
        next: () => {
          this.successMessage = 'Product created successfully!';
          this.saving = false;
          setTimeout(() => this.router.navigate(['/admin/products']), 1500);
        },
        error: (err) => {
          this.error = err.error?.message || 'Failed to create product.';
          this.saving = false;
        }
      });
    }
  }

  /**
   * Merge the per-language "What's included" lines into the preserved product metadata.
   * Existing metadata keys (e.g. seeded sNo/note) are kept intact; empty lines are dropped.
   * Returns `{}` when there is nothing to store.
   */
  private buildMetadata(): Record<string, any> {
    const base: Record<string, any> = this.metadata ? { ...this.metadata } : {};

    const includes: Record<string, string[]> = {};
    for (const t of this.translations) {
      const items = t.includes.map(s => s.trim()).filter(s => s.length > 0);
      if (items.length) {
        includes[t.language] = items;
      }
    }

    if (Object.keys(includes).length) {
      base['includes'] = includes;
    } else {
      delete base['includes'];
    }

    return base;
  }

  private validateForm(): boolean {
    if (!this.sku.trim()) { this.error = 'SKU is required.'; return false; }
    if (!this.slug.trim()) { this.error = 'Slug is required.'; return false; }
    if (!this.categorySlug) { this.error = 'Category is required.'; return false; }
    if (!this.typeSlug) { this.error = 'Type is required.'; return false; }
    if (!this.price || this.price <= 0) { this.error = 'Price must be greater than 0.'; return false; }
    if (!this.translations[0]?.title?.trim()) { this.error = 'At least one title is required.'; return false; }
    return true;
  }

  /** i18n key for a category/type slug (prettified slug for legacy values). */
  labelKey(slug: string): string {
    return taxonomyLabelKey(slug);
  }
}
