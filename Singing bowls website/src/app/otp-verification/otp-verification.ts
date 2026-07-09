import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-otp-verification',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './otp-verification.html',
  styleUrls: ['./otp-verification.css']
})
export class OtpVerificationComponent implements OnInit, OnDestroy {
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
  private readonly resendDurationSeconds = 60;
  private resendInterval: any;
  // Absolute time (ms since epoch) when the resend cooldown ends. The countdown
  // is derived from this timestamp on every tick instead of decrementing a
  // counter, so it stays accurate even when the browser throttles or pauses
  // timers in a backgrounded/inactive tab.
  private resendEndTime = 0;
  private readonly onVisibilityChange = () => this.refreshResendCountdown();

  ngOnInit() {
    this.startResendTimer();
    // Recompute the countdown as soon as the tab becomes visible again, in case
    // the interval was throttled/paused while the tab was in the background.
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  ngOnDestroy() {
    this.clearResendInterval();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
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
    this.startResendTimer();
    this.clearOtp();
  }

  private startResendTimer() {
    this.clearResendInterval();
    this.canResend = false;
    this.resendEndTime = Date.now() + this.resendDurationSeconds * 1000;
    this.refreshResendCountdown();
    this.resendInterval = setInterval(() => this.refreshResendCountdown(), 1000);
  }

  // Recomputes the remaining seconds from the stored end timestamp. Safe to call
  // on every interval tick or whenever the tab regains focus; it always reflects
  // real elapsed wall-clock time rather than the number of ticks that fired.
  private refreshResendCountdown() {
    const remainingSeconds = Math.ceil((this.resendEndTime - Date.now()) / 1000);
    this.resendTimer = Math.max(0, remainingSeconds);
    if (this.resendTimer <= 0) {
      this.canResend = true;
      this.clearResendInterval();
    }
  }

  private clearResendInterval() {
    if (this.resendInterval) {
      clearInterval(this.resendInterval);
      this.resendInterval = null;
    }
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
