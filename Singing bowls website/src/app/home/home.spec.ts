import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { TranslateTestingModule } from '../testing/translate-testing';
import { Home } from './home';

describe('Home', () => {
  let component: Home;
  let fixture: ComponentFixture<Home>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Home, RouterTestingModule, TranslateTestingModule],
      // Home -> CartService and the featured-products request both need HttpClient.
      providers: [provideHttpClient(), provideHttpClientTesting()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders every hero slide and its dot control', () => {
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelectorAll('.hero-carousel .slide').length).toBe(component.heroSlides.length);
    expect(host.querySelectorAll('.hero-dot').length).toBe(component.heroSlides.length);
    // Five photo slides carry artwork; the values slide is built from HTML.
    expect(host.querySelectorAll('.slide-media').length).toBe(5);
    expect(host.querySelectorAll('.slide--values .values-grid li').length).toBe(4);
  });

  it('wraps around when advancing past the last slide', () => {
    component.currentIndex = component.heroSlides.length - 1;
    component.next();
    expect(component.currentIndex).toBe(0);
    component.prev();
    expect(component.currentIndex).toBe(component.heroSlides.length - 1);
  });

  it('scrolls to the collections section instead of navigating', () => {
    const section = fixture.nativeElement.querySelector('#' + component.collectionsAnchor);
    expect(section).toBeTruthy();
    const scrollSpy = spyOn(section, 'scrollIntoView');
    const event = new MouseEvent('click');
    const preventSpy = spyOn(event, 'preventDefault');

    component.scrollToSection(component.collectionsAnchor, event);

    expect(preventSpy).toHaveBeenCalled();
    expect(scrollSpy).toHaveBeenCalled();
  });
});
