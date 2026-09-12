import { Routes } from '@angular/router';
import { Home } from './home/home';
import { ProductsComponent } from './products/products';
import { ProductDetailComponent } from './products/product-detail/product-detail';
import { About } from './about/about';
import { Contact } from './contact/contact';
import { CartComponent } from './cart/cart';
import { CheckoutComponent } from './checkout/checkout';
import { SignInComponent } from './signin/signin';
import { AccountComponent } from './account/account';
import { InfoComponent } from './info/info';
import { authGuard } from './guards/auth.guard';
import { adminGuard } from './guards/admin.guard';
import { AdminLayoutComponent } from './admin/admin-layout/admin-layout';
import { AdminDashboardComponent } from './admin/admin-dashboard/admin-dashboard';
import { AdminProductsComponent } from './admin/admin-products/admin-products';
import { ProductFormComponent } from './admin/product-form/product-form';
import { AdminDiscountCodesComponent } from './admin/admin-discount-codes/admin-discount-codes';
import { AdminOrdersComponent } from './admin/admin-orders/admin-orders';
import { AdminOrderDetailComponent } from './admin/admin-order-detail/admin-order-detail';
import { AdminUsersComponent } from './admin/admin-users/admin-users';
import { AdminRestockRequestsComponent } from './admin/admin-restock-requests/admin-restock-requests';

export const routes: Routes = [
  { path: '', component: Home, title: 'AUMSHOP — Accueil' },
  { path: 'products/:id', component: ProductDetailComponent, title: 'AUMSHOP — Produit' },
  { path: 'products', component: ProductsComponent, title: 'AUMSHOP — Produits' },
  { path: 'about', component: About, title: 'AUMSHOP — À propos' },
  { path: 'contact', component: Contact, title: 'AUMSHOP — Contact' },
  { path: 'info/:page', component: InfoComponent, title: 'AUMSHOP — Info' },
  { path: 'cart', component: CartComponent, title: 'AUMSHOP — Panier' },
  { path: 'checkout', component: CheckoutComponent, title: 'AUMSHOP — Checkout', canActivate: [authGuard] },
  { path: 'signin', component: SignInComponent, title: 'AUMSHOP — Connexion' },
  { path: 'account', component: AccountComponent, title: 'AUMSHOP — Mon Compte', canActivate: [authGuard] },
  {
    path: 'admin',
    component: AdminLayoutComponent,
    canActivate: [adminGuard],
    children: [
      { path: '', component: AdminDashboardComponent, title: 'Admin — Dashboard' },
      { path: 'products', component: AdminProductsComponent, title: 'Admin — Products' },
      { path: 'products/new', component: ProductFormComponent, title: 'Admin — New Product' },
      { path: 'products/:id/edit', component: ProductFormComponent, title: 'Admin — Edit Product' },
      { path: 'discount-codes', component: AdminDiscountCodesComponent, title: 'Admin — Discount Codes' },
      { path: 'orders', component: AdminOrdersComponent, title: 'Admin — Orders' },
      { path: 'orders/:id', component: AdminOrderDetailComponent, title: 'Admin — Order Detail' },
      { path: 'users', component: AdminUsersComponent, title: 'Admin — Users' },
      { path: 'restock-requests', component: AdminRestockRequestsComponent, title: 'Admin — Restock requests' },
    ]
  }
];
