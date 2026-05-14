import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-otp-verification',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './otp-verification.html',
  styleUrls: ['./otp-verification.css']
})
export class OtpVerificationComponent {
  @Input() email: string = '';
  @Input() verificationType: 'registration' | 'password-reset' = 'registration';
  @Output() otpVerified = new EventEmitter<string>();
  @Output() resendOtp = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  otp: string = '';
  errorMessage: string = '';
  successMessage: string = '';
  isVerifying: boolean = false;
  canResend: boolean = false;
  resendTimer: number = 60;
  private resendInterval: any;

  ngOnInit() {
    this.startResendTimer();
  }

  ngOnDestroy() {
    if (this.resendInterval) {
      clearInterval(this.resendInterval);
    }
  }

  onOtpInput() {
    // Clear error when typing
    if (this.errorMessage) {
      this.errorMessage = '';
    }
    // Only allow numbers and max 6 digits
    this.otp = this.otp.replace(/[^0-9]/g, '').slice(0, 6);
  }

  verifyOtp() {
    if (this.otp.length !== 6) {
      this.errorMessage = 'Please enter all 6 digits';
      return;
    }

    this.isVerifying = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.otpVerified.emit(this.otp);
  }

  onResendClick() {
    if (!this.canResend) return;
    
    this.resendOtp.emit();
    this.canResend = false;
    this.resendTimer = 60;
    this.startResendTimer();
    this.clearOtp();
  }

  private startResendTimer() {
    this.resendInterval = setInterval(() => {
      this.resendTimer--;
      if (this.resendTimer <= 0) {
        this.canResend = true;
        clearInterval(this.resendInterval);
      }
    }, 1000);
  }

  clearOtp() {
    this.otp = '';
    this.errorMessage = '';
    this.isVerifying = false;
  }

  onCancelClick() {
    this.cancel.emit();
  }

  setError(message: string) {
    this.errorMessage = message;
    this.isVerifying = false;
  }

  setSuccess(message: string) {
    this.successMessage = message;
    this.errorMessage = '';
    this.isVerifying = false;
  }

  resetVerifyingState() {
    this.isVerifying = false;
  }
}
