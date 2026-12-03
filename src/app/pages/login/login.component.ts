import { isPlatformBrowser } from '@angular/common';
import { Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LanguageService } from '@wawjs/ngx-translate';
import { AppTranslatePipe } from '../../core/i18n/translate.pipe';
import { AuthService } from '../../core/services/auth.service';

@Component({
	selector: 'app-login',
	imports: [RouterLink, AppTranslatePipe],
	templateUrl: './login.component.html',
	styleUrl: './login.component.scss',
})
export class LoginComponent implements OnInit {
	protected readonly authService = inject(AuthService);
	private readonly _languageService = inject(LanguageService);
	private readonly _router = inject(Router);
	private readonly _platformId = inject(PLATFORM_ID);

	protected readonly isEn = computed(() => this._languageService.language() === 'en');
	protected readonly isGoogleSigningIn = signal(false);
	protected readonly isAnonSigningIn = signal(false);
	protected readonly externalAuthMode = signal(false);

	ngOnInit(): void {
		if (!isPlatformBrowser(this._platformId) || this.authService.isNativeApp) {
			return;
		}

		// Clean up any leftover redirect flags from earlier versions
		window.sessionStorage.removeItem('mysport_native_auth');
		window.sessionStorage.removeItem('mysport_native_redirect_started');

		const search = new URLSearchParams(window.location.search);
		if (search.get('nativeAuth') === '1') {
			this.externalAuthMode.set(true);
		}
	}

	protected async handleExternalGoogleClick(): Promise<void> {
		this.isGoogleSigningIn.set(true);
		try {
			await this.authService.completeExternalGooglePopup();
		} finally {
			this.isGoogleSigningIn.set(false);
		}
	}

	protected async handleGoogleSignIn(): Promise<void> {
		this.isGoogleSigningIn.set(true);
		try {
			const user = await this.authService.signInWithGoogle();
			if (user) {
				await this._router.navigate(['/profile']);
			}
		} finally {
			this.isGoogleSigningIn.set(false);
		}
	}

	protected async handleAnonymousSignIn(): Promise<void> {
		this.isAnonSigningIn.set(true);
		try {
			const user = await this.authService.signInAnonymously();
			if (user) {
				await this._router.navigate(['/profile']);
			}
		} finally {
			this.isAnonSigningIn.set(false);
		}
	}

	protected async handleLinkGoogle(): Promise<void> {
		this.isGoogleSigningIn.set(true);
		try {
			const user = await this.authService.linkWithGoogle();
			if (user) {
				await this._router.navigate(['/profile']);
			}
		} finally {
			this.isGoogleSigningIn.set(false);
		}
	}
}
