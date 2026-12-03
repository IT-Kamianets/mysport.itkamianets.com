import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, PLATFORM_ID, effect, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { CanonicalService } from '@wawjs/ngx-default';
import { LanguageService } from '@wawjs/ngx-translate';
import { ThemeService } from '@wawjs/ngx-ui';
import { filter } from 'rxjs';
import { environment, type AppLanguage } from '../environments/environment';
import { CloudSyncService } from './core/services/cloud-sync.service';
import { SidebarComponent } from './layouts/sidebar/sidebar.component';

@Component({
	selector: 'app-root',
	imports: [RouterOutlet, SidebarComponent],
	template: `
		<div class="flex min-h-screen flex-col lg:flex-row">
			<app-sidebar />
			<main class="app-main-shell min-w-0 flex-1">
				<router-outlet />
			</main>
		</div>
	`,
})
export class App {
	private readonly _canonicalService = inject(CanonicalService);
	private readonly _cloudSyncService = inject(CloudSyncService);
	private readonly _destroyRef = inject(DestroyRef);
	private readonly _document = inject(DOCUMENT);
	private readonly _languageService = inject(LanguageService);
	private readonly _platformId = inject(PLATFORM_ID);
	private readonly _router = inject(Router);
	private readonly _themeService = inject(ThemeService);

	constructor() {
		this._canonicalService.initialize();

		if (isPlatformBrowser(this._platformId)) {
			this._initNavigationScrollReset();
			this._initMobileKeyboardHandling();
		}

		effect(() => {
			const language = this._languageService.language();
			const htmlLang =
				(environment.languages.find((item: AppLanguage) => item.code === language) as AppLanguage | undefined)?.htmlLang ?? language;

			if (htmlLang) {
				this._document.documentElement.lang = htmlLang;
			}
		});

		effect(() => {
			const mode = this._themeService.mode();
			const doc = this._document.documentElement;
			if (mode === 'dark') {
				doc.style.setProperty('--c-text', '#ecdeff');
				doc.style.setProperty('--c-text-strong', '#ffffff');
				doc.style.setProperty('--c-highlight', '#d8b4fe');
				doc.style.setProperty('--c-accent', '#c084fc');
				doc.style.setProperty('--c-neon', '#b026ff');
				doc.style.setProperty('--c-stripe', 'rgba(176, 38, 255, 0.08)');
			} else {
				doc.style.setProperty('--c-text', '#3b1a06');
				doc.style.setProperty('--c-text-strong', '#1c0a00');
				doc.style.setProperty('--c-highlight', '#ea580c');
				doc.style.setProperty('--c-accent', '#f97316');
				doc.style.setProperty('--c-neon', '#ff6b2b');
				doc.style.setProperty('--c-stripe', 'rgba(234, 88, 12, 0.07)');
			}
		});
	}

	private _initNavigationScrollReset(): void {
		this._router.events
			.pipe(
				filter((event): event is NavigationEnd => event instanceof NavigationEnd),
				takeUntilDestroyed(this._destroyRef),
			)
			.subscribe(() => {
				const activeEl = this._document.activeElement;
				if (activeEl instanceof HTMLElement && _isEditableField(activeEl)) {
					activeEl.blur();
				}

				const scrollToTop = () => {
					window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
					this._document.documentElement.scrollTop = 0;
					this._document.body.scrollTop = 0;
					const shell = this._document.querySelector('.app-main-shell');
					if (shell) {
						shell.scrollTop = 0;
					}
				};

				scrollToTop();
				requestAnimationFrame(scrollToTop);
			});
	}

	private _initMobileKeyboardHandling(): void {
		const isNative = Capacitor.isNativePlatform();
		const docEl = this._document.documentElement;
		let focusScrollTimer: ReturnType<typeof setTimeout> | null = null;
		let blurResetTimer: ReturnType<typeof setTimeout> | null = null;

		const scrollFocusedIntoView = () => {
			const activeEl = this._document.activeElement;
			if (!(activeEl instanceof HTMLElement) || !_isEditableField(activeEl)) {
				return;
			}
			if (focusScrollTimer !== null) {
				clearTimeout(focusScrollTimer);
			}
			focusScrollTimer = setTimeout(() => {
				focusScrollTimer = null;
				activeEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
			}, 180);
		};

		const onFocusIn = (event: FocusEvent) => {
			const target = event.target;
			if (!(target instanceof HTMLElement) || !_isEditableField(target)) {
				return;
			}
			if (blurResetTimer !== null) {
				clearTimeout(blurResetTimer);
				blurResetTimer = null;
			}
			if (!isNative && window.innerWidth < 1024) {
				docEl.classList.add('keyboard-open');
			}
			scrollFocusedIntoView();
		};

		const onFocusOut = () => {
			if (isNative) {
				return;
			}
			if (blurResetTimer !== null) {
				clearTimeout(blurResetTimer);
			}
			blurResetTimer = setTimeout(() => {
				blurResetTimer = null;
				const activeEl = this._document.activeElement;
				if (!(activeEl instanceof HTMLElement) || !_isEditableField(activeEl)) {
					docEl.classList.remove('keyboard-open');
				}
			}, 120);
		};

		const onNativeKeyboard = (event: Event) => {
			const detail = (event as CustomEvent<{ open?: boolean }>).detail;
			if (detail?.open) {
				scrollFocusedIntoView();
			}
		};

		this._document.addEventListener('focusin', onFocusIn, true);
		this._document.addEventListener('focusout', onFocusOut, true);
		window.addEventListener('mysport-keyboard', onNativeKeyboard);

		this._destroyRef.onDestroy(() => {
			if (focusScrollTimer !== null) clearTimeout(focusScrollTimer);
			if (blurResetTimer !== null) clearTimeout(blurResetTimer);
			this._document.removeEventListener('focusin', onFocusIn, true);
			this._document.removeEventListener('focusout', onFocusOut, true);
			window.removeEventListener('mysport-keyboard', onNativeKeyboard);
		});
	}
}

function _isEditableField(el: HTMLElement): boolean {
	if (el.isContentEditable) {
		return true;
	}
	if (el instanceof HTMLTextAreaElement) {
		return !el.readOnly && !el.disabled;
	}
	if (el instanceof HTMLInputElement) {
		const nonKeyboardTypes = new Set([
			'button',
			'checkbox',
			'color',
			'file',
			'hidden',
			'image',
			'radio',
			'range',
			'reset',
			'submit',
		]);
		return !el.readOnly && !el.disabled && !nonKeyboardTypes.has(el.type);
	}
	return false;
}
