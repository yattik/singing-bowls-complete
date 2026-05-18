import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';

@Component({
  selector: 'app-confirmation-dialog',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  templateUrl: './confirmation-dialog.html',
  styleUrls: ['./confirmation-dialog.css']
})
export class ConfirmationDialogComponent {
  @Input() isOpen = false;
  @Input() titleKey = 'DIALOG.CONFIRM_TITLE';
  @Input() messageKey = 'DIALOG.CONFIRM_MESSAGE';
  @Input() confirmTextKey = 'DIALOG.CONFIRM';
  @Input() cancelTextKey = 'DIALOG.CANCEL';
  @Input() iconClass = 'fa-question-circle';
  @Input() iconColor = '#f39c12';
  
  @Output() confirmed = new EventEmitter<void>();
  @Output() cancelled = new EventEmitter<void>();

  onConfirm(): void {
    this.confirmed.emit();
  }

  onCancel(): void {
    this.cancelled.emit();
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.onCancel();
    }
  }
}
