import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToastService, Toast } from '../../services/toast.service';

@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="toast-container">
      <div 
        *ngFor="let toast of toasts$ | async" 
        class="toast toast--{{toast.type}}"
        (click)="dismiss(toast.id)">
        <span class="toast__icon">
          <ng-container [ngSwitch]="toast.type">
            <span *ngSwitchCase="'success'">✓</span>
            <span *ngSwitchCase="'error'">✕</span>
            <span *ngSwitchCase="'warning'">⚠</span>
            <span *ngSwitchDefault>ℹ</span>
          </ng-container>
        </span>
        <span class="toast__message">{{ toast.message }}</span>
        <button class="toast__close" (click)="dismiss(toast.id); $event.stopPropagation()">×</button>
      </div>
    </div>
  `,
  styles: [`
    .toast-container {
      position: fixed;
      bottom: 20px;
      right: 20px;
      z-index: 10000;
      display: flex;
      flex-direction: column;
      gap: 10px;
      max-width: 400px;
    }
    .toast {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      cursor: pointer;
      animation: slideIn 0.3s ease-out;
      color: white;
    }
    @keyframes slideIn {
      from {
        transform: translateX(100%);
        opacity: 0;
      }
      to {
        transform: translateX(0);
        opacity: 1;
      }
    }
    .toast--success {
      background: #22c55e;
    }
    .toast--error {
      background: #ef4444;
    }
    .toast--warning {
      background: #f59e0b;
    }
    .toast--info {
      background: #3b82f6;
    }
    .toast__icon {
      font-size: 18px;
      flex-shrink: 0;
    }
    .toast__message {
      flex: 1;
      font-size: 14px;
      line-height: 1.4;
    }
    .toast__close {
      background: none;
      border: none;
      color: inherit;
      font-size: 20px;
      cursor: pointer;
      padding: 0;
      line-height: 1;
      opacity: 0.7;
    }
    .toast__close:hover {
      opacity: 1;
    }
    @media (max-width: 480px) {
      .toast-container {
        right: 0.75rem;
        bottom: max(0.75rem, env(safe-area-inset-bottom));
        left: 0.75rem;
        max-width: none;
      }
      .toast {
        width: 100%;
        min-height: 52px;
        padding: 12px 14px;
        animation-name: slideUp;
      }
      .toast__message {
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .toast__close {
        width: 32px;
        height: 32px;
        flex-shrink: 0;
      }
    }
    @keyframes slideUp {
      from {
        transform: translateY(100%);
        opacity: 0;
      }
      to {
        transform: translateY(0);
        opacity: 1;
      }
    }
  `]
})
export class ToastComponent {
  get toasts$() {
    return this.toastService.toasts$;
  }

  constructor(private toastService: ToastService) {}

  dismiss(id: number): void {
    this.toastService.remove(id);
  }
}
