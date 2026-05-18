import { Injectable } from '@angular/core';

// Backend product structure
export interface BackendProduct {
  id: string;
  sku: string;
  slug: string;
  categorySlug: string;
  typeSlug: string;
  chakra: string;
  price: number;
  originalPrice?: number;
  stockQuantity: number;
  weightKg: number;
  diameterCm: number;
  translations: {
    language: string;
    title: string;
    description: string;
    highlights: string[];
    includes: string[];
  }[];
  media: {
    type: string;
    url: string;
    isPrimary: boolean;
    sortOrder: number;
  }[];
  featured: boolean;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

// Frontend product structure (legacy format)
export interface FrontendProduct {
  id: string;
  title: string;
  type: string;
  chakra: string;
  weight: number; // in grams
  diameter?: number; // in cm
  price: number;
  originalPrice?: number;
  bg: string; // primary image URL
  stockQuantity: number;
  featured?: boolean;
  description?: string;
  highlights?: string[];
  includes?: string[];
  images?: string[]; // all media URLs
}

@Injectable({
  providedIn: 'root'
})
export class ProductTransformService {
  
  /**
   * Transform a single backend product to frontend format
   * @param backendProduct - Product from backend API
   * @param preferredLanguage - Language code (default: 'en')
   * @returns Transformed product in frontend format
   */
  transformProduct(backendProduct: BackendProduct, preferredLanguage: string = 'en'): FrontendProduct {
    // Get translation for preferred language, fallback to English, or first available
    const translation = this.getTranslation(backendProduct.translations, preferredLanguage);
    
    // Get primary image or first available image
    const primaryImage = this.getPrimaryImage(backendProduct.media);
    
    // Get all image URLs
    const allImages = backendProduct.media
      .filter(m => m.type === 'image')
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(m => m.url);

    return {
      id: backendProduct.id,
      title: translation.title,
      type: this.formatType(backendProduct.typeSlug),
      chakra: backendProduct.chakra,
      weight: Math.round(backendProduct.weightKg * 1000), // Convert kg to grams
      diameter: backendProduct.diameterCm,
      price: backendProduct.price,
      originalPrice: backendProduct.originalPrice,
      bg: primaryImage,
      stockQuantity: backendProduct.stockQuantity,
      featured: backendProduct.featured,
      description: translation.description,
      highlights: translation.highlights,
      includes: translation.includes,
      images: allImages
    };
  }

  /**
   * Transform an array of backend products
   */
  transformProducts(backendProducts: BackendProduct[], preferredLanguage: string = 'en'): FrontendProduct[] {
    return backendProducts.map(product => this.transformProduct(product, preferredLanguage));
  }

  /**
   * Get translation for preferred language with fallbacks
   */
  private getTranslation(translations: BackendProduct['translations'], preferredLanguage: string) {
    // Try preferred language
    let translation = translations.find(t => t.language === preferredLanguage);
    
    // Fallback to English
    if (!translation) {
      translation = translations.find(t => t.language === 'en');
    }
    
    // Fallback to first available
    if (!translation && translations.length > 0) {
      translation = translations[0];
    }
    
    // Default values if no translation found
    return translation || {
      language: 'en',
      title: 'Untitled Product',
      description: '',
      highlights: [],
      includes: []
    };
  }

  /**
   * Get primary image URL
   */
  private getPrimaryImage(media: BackendProduct['media']): string {
    // Find primary image
    const primary = media.find(m => m.type === 'image' && m.isPrimary);
    if (primary) return primary.url;
    
    // Find first image
    const firstImage = media.find(m => m.type === 'image');
    if (firstImage) return firstImage.url;
    
    // Return placeholder
    return '/assets/images/placeholder.jpg';
  }

  /**
   * Format type slug to readable format
   */
  private formatType(typeSlug: string): string {
    return typeSlug
      .split('-')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  }

  /**
   * Transform frontend product back to backend format for updates
   * (Used when creating/updating products, less common in frontend)
   */
  transformToBackend(frontendProduct: FrontendProduct, language: string = 'en'): Partial<BackendProduct> {
    return {
      id: frontendProduct.id,
      chakra: frontendProduct.chakra,
      price: frontendProduct.price,
      originalPrice: frontendProduct.originalPrice,
      stockQuantity: frontendProduct.stockQuantity,
      weightKg: frontendProduct.weight / 1000, // Convert grams to kg
      diameterCm: frontendProduct.diameter || 0,
      featured: frontendProduct.featured || false,
      translations: [{
        language: language,
        title: frontendProduct.title,
        description: frontendProduct.description || '',
        highlights: frontendProduct.highlights || [],
        includes: frontendProduct.includes || []
      }]
    };
  }
}
