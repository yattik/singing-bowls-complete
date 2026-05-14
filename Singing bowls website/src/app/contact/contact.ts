import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';

interface ContactForm {
  name: string;
  email: string;
  message: string;
}

@Component({
  selector: 'app-contact',
  imports: [CommonModule, FormsModule, TranslateModule, RouterModule],
  templateUrl: './contact.html',
  styleUrl: './contact.css'
})
export class Contact {
  form: ContactForm = {
    name: '',
    email: '',
    message: ''
  };
  
  isSubmitting = false;
  successMessage = '';
  errorMessage = '';
  
  constructor(private http: HttpClient) {}
  
  onSubmit(): void {
    if (!this.form.name || !this.form.email || !this.form.message) {
      this.errorMessage = 'Please fill in all fields';
      return;
    }
    
    this.isSubmitting = true;
    this.successMessage = '';
    this.errorMessage = '';
    
    this.http.post(`${environment.apiUrl}/contact`, this.form).subscribe({
      next: () => {
        this.successMessage = 'Message sent successfully! We will get back to you soon.';
        this.form = { name: '', email: '', message: '' };
        this.isSubmitting = false;
      },
      error: (error) => {
        console.error('Error sending message:', error);
        this.errorMessage = 'Failed to send message. Please try again or email us directly.';
        this.isSubmitting = false;
      }
    });
  }
}
