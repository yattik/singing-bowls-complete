# GitHub Copilot Instructions for Tibetan Singing Bowls E-commerce Website

## Project Overview
This is an Angular-based e-commerce website for selling Tibetan singing bowls and related spiritual/wellness items. The client specializes in handcrafted items from Nepal and India.

## Business Context
- **Primary Goal**: Online sales of Tibetan singing bowls and spiritual wellness products
- **Target Market**: Customers interested in meditation, sound therapy, and spiritual wellness
- **Brand**: AUMSHOP
- **Geographic**: International shipping with special pricing tiers (Free shipping from €200)

## Technical Architecture

### Frontend Stack
- **Framework**: Angular 20.2.0
- **Language**: TypeScript
- **Styling**: CSS with component-based styles
- **Build Tool**: Angular CLI with esbuild
- **Deployment**: Cloud platform (AWS/Google Cloud)

### Backend Integration Requirements
- Frontend should be **backend-agnostic** for easy integration
- Use interfaces and models that can easily connect to REST APIs
- Implement service layer pattern for data fetching
- Ensure separation of concerns between UI and data logic
- Mock data should be easily replaceable with real API calls

### Internationalization (i18n)
- **CRITICAL**: All text must be internationalized using Angular i18n
- **Languages supported**: English (en), French (fr), German (de), Spanish (es)
- **Translation files location**: `src/assets/i18n/`
- **Rule**: NEVER hardcode text strings - always use translation keys
- **When adding new features**: Always update ALL language files simultaneously

## Product Categories Structure

### 1. Bols Chantants (Singing Bowls)
- Bol chantant sans engravure (Plain singing bowl)
- Bol chantant gravé (Engraved singing bowl)
- Bol chantant Full Moon (Full Moon singing bowl)
- Bol chantant ancienne (Antique singing bowl)
- Accessoires bol chantant (Singing bowl accessories)
- Bol chantant gros volume (4kg et +) (Large volume singing bowls 4kg+)

### 2. Instruments Sonores (Sound Instruments)
- Diapasons (Tuning forks)
- Bol en cristal (Crystal bowls)
- Cymbales et cloches (Cymbals and bells)
- Tambour (Drums)
- Autres (Other)

### 3. Gongs
- Gong solaires (Solar gongs)
- Gong lunaires (Lunar gongs)
- Accessoires gong (Gong accessories)

### 4. Bien-être (Wellness)
- Encens (Incense)
- Statues (Statues)
- Accessoires ayurvédiques (Ayurvedic accessories)
- Accessoires réflexologie (Reflexology accessories)
- Malas (Malas)
- Bracelets (Bracelets)

## Code Development Guidelines

### Component Structure
- Follow Angular component best practices
- Use standalone components where appropriate
- Implement proper lifecycle hooks
- Ensure components are reusable and modular

### Data Models
```typescript
// Example product interface for backend integration
interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  subcategory: string;
  price: number;
  weight?: number;
  chakra?: ChakraType;
  images: string[];
  description: string;
  inStock: boolean;
  featured?: boolean;
}

interface ProductCategory {
  id: string;
  name: string;
  nameKey: string; // Translation key
  parentCategory?: string;
}
```

### Service Layer Pattern
- Create dedicated services for each domain (ProductService, CartService, etc.)
- Use dependency injection
- Implement error handling and loading states
- Make services easily adaptable for real API integration

### Translation Requirements
- **Mandatory**: Use Angular i18n pipe or service for all user-facing text
- **Translation key format**: Use hierarchical keys (e.g., `PRODUCTS.BOWLS.PLAIN`)
- **New features**: When adding new UI elements, immediately add translation keys to all language files
- **Testing**: Verify translations work across all supported languages

### Styling Guidelines
- Use component-scoped CSS
- Implement responsive design (mobile-first approach)
- Follow consistent color scheme and typography
- Use CSS custom properties for theme variables

### Cart and E-commerce Features
- Implement cart functionality with local storage persistence
- Add quantity management and price calculations
- Include shipping calculation logic (free shipping threshold: €200)
- Implement product filtering and search capabilities
- Add wishlist/favorites functionality

### Audio/Media Integration
- Support for sound files (bowl audio samples)
- Image galleries for products
- Video support for product demonstrations
- Lazy loading for media assets

## File Organization
```
src/
├── app/
│   ├── shared/           # Shared components, pipes, directives
│   ├── core/            # Singleton services, guards, interceptors
│   ├── features/        # Feature modules
│   ├── models/          # TypeScript interfaces and models
│   └── services/        # Business logic services
├── assets/
│   ├── i18n/           # Translation files (CRITICAL)
│   ├── images/         # Product images and assets
│   └── audio/          # Sound files for bowls
└── environments/       # Environment configurations
```

## Development Priorities

### 1. Always Consider Translation
- Before writing any user-facing text, add translation keys
- Update all language files when adding new features
- Test with different languages during development

### 2. Backend-Ready Architecture
- Create clear interfaces for data models
- Implement service layer that can easily connect to REST APIs
- Use dependency injection for easy testing and mocking
- Separate business logic from UI components

### 3. E-commerce Best Practices
- Implement proper cart management
- Add product filtering and search
- Include wishlist functionality
- Ensure mobile responsiveness
- Implement proper loading states and error handling

### 4. Performance Considerations
- Use lazy loading for routes and large components
- Implement virtual scrolling for large product lists
- Optimize images and media files
- Use OnPush change detection strategy where appropriate

## Specific Implementation Notes

### Product Categories Implementation
- Create enum for product categories matching the provided structure
- Implement hierarchical category navigation
- Add category-specific filtering options
- Include chakra-based filtering for singing bowls

### Chakra System Integration
- Implement chakra-based product categorization
- Add chakra color coding and symbols
- Include educational content about chakras and sound therapy

### Audio Features
- Add audio preview functionality for singing bowls
- Implement volume controls and audio player
- Support multiple audio formats for browser compatibility

## Testing Strategy
- Unit tests for services and business logic
- Component testing for UI interactions
- E2E testing for critical user flows (product browsing, cart, checkout)
- Multi-language testing to ensure i18n works correctly

## Deployment Considerations
- Ensure build process works for cloud deployment
- Configure environment-specific settings
- Implement proper error logging and monitoring hooks
- Ensure SEO optimization for product pages

Remember: This is a client project requiring professional quality, internationalization, and backend integration readiness. Always prioritize code maintainability, scalability, and the seamless integration of translation features.
