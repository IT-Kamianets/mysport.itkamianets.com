import { isPlatformBrowser } from '@angular/common';
import { Component, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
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
	private readonly _router = inject(Router);
	private readonly _platformId = inject(PLATFORM_ID);

	protected readonly isGoogleSigningIn = signal(false);
	protected readonly isAnonSigningIn = signal(false);
	protected readonly externalAuthMode = signal(false);

	async ngOnInit(): Promise<void> {
		if (!isPlatformBrowser(this._platformId) || this.authService.isNativeApp) {
			return;
		}

		const search = new URLSearchParams(window.location.search);
		const isExternalBridge =
			search.get('nativeAuth') === '1' ||
			window.sessionStorage.getItem('mysport_native_auth') === '1';

		if (!isExternalBridge) {
			return;
		}

		this.externalAuthMode.set(true);
		this.isGoogleSigningIn.set(true);
		try {
			await this.authService.handleExternalAuthPage();
		} finally {
			this.isGoogleSigningIn.set(false);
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
