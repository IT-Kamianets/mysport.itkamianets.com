import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
	Auth,
	GoogleAuthProvider,
	OAuthCredential,
	User,
	signInAnonymously as firebaseSignInAnonymously,
	signOut as firebaseSignOut,
	getAuth,
	linkWithCredential,
	linkWithPopup,
	onAuthStateChanged,
	signInWithCredential,
	signInWithPopup,
} from 'firebase/auth';
import { firebaseConfig } from '../../../environments/firebase.config';

const APP_AUTH_CALLBACK_URL = 'com.itkamianets.mysport://auth';

@Injectable({
	providedIn: 'root',
})
export class AuthService {
	private readonly _platformId = inject(PLATFORM_ID);
	private readonly _router = inject(Router);
	private _app: FirebaseApp | null = null;
	private _auth: Auth | null = null;
	private readonly _beforeSignOutHandlers: (() => Promise<void>)[] = [];

	public readonly isNativeApp =
		isPlatformBrowser(this._platformId) && Capacitor.isNativePlatform();

	public readonly currentUser = signal<User | null>(null);
	public readonly loading = signal<boolean>(true);
	public readonly error = signal<string | null>(null);
	public readonly successMessage = signal<string | null>(null);
	public readonly isNativeGooglePending = signal<boolean>(false);
	public readonly nativeAuthRedirectUrl = signal<string | null>(null);

	public readonly isAuthenticated = computed(() => this.currentUser() !== null);
	public readonly isAnonymous = computed(() => this.currentUser()?.isAnonymous ?? false);

	public get firebaseApp(): FirebaseApp | null {
		return this._app;
	}

	constructor() {
		if (isPlatformBrowser(this._platformId)) {
			this._initFirebase();
		} else {
			this.loading.set(false);
		}
	}

	private _initFirebase(): void {
		try {
			this._app = getApps().length > 0 ? getApps()[0]! : initializeApp(firebaseConfig);
			this._auth = getAuth(this._app);

			onAuthStateChanged(this._auth, (user) => {
				this.currentUser.set(user);
				this.loading.set(false);
			});

			if (this.isNativeApp) {
				void App.addListener('appUrlOpen', ({ url }) => {
					void this._handleAppUrlOpen(url);
				});
				void Browser.addListener('browserFinished', () => {
					this.isNativeGooglePending.set(false);
				});
			}

			isSupported()
				.then((supported) => {
					if (supported && this._app) {
						getAnalytics(this._app);
					}
				})
				.catch(() => {});
		} catch (err: unknown) {
			console.error('Firebase init error:', err);
			this.loading.set(false);
		}
	}

	/**
	 * Sign in with Google provider.
	 * On native Capacitor Android, opens Google sign-in in the external system browser (Chrome Custom Tab)
	 * so Google does not block embedded WebView OAuth.
	 */
	public async signInWithGoogle(): Promise<User | null> {
		this.error.set(null);
		this.successMessage.set(null);

		if (!this._auth) {
			this.error.set('Firebase auth is not available');
			return null;
		}

		if (this.isNativeApp) {
			await this._openExternalGoogleLogin();
			return null;
		}

		const user = this.currentUser();
		const provider = new GoogleAuthProvider();
		provider.setCustomParameters({ prompt: 'select_account' });

		if (user && user.isAnonymous) {
			return this.linkWithGoogle();
		}

		try {
			const result = await signInWithPopup(this._auth, provider);
			this.currentUser.set(result.user);
			return result.user;
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : 'Помилка входу через Google';
			this.error.set(message);
			console.error('Google sign in error:', err);
			return null;
		}
	}

	/**
	 * Sign in anonymously (guest mode).
	 */
	public async signInAnonymously(): Promise<User | null> {
		this.error.set(null);
		this.successMessage.set(null);

		if (!this._auth) {
			this.error.set('Firebase auth is not available');
			return null;
		}

		try {
			const result = await firebaseSignInAnonymously(this._auth);
			this.currentUser.set(result.user);
			return result.user;
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : 'Помилка анонімного входу';
			this.error.set(message);
			console.error('Anonymous sign in error:', err);
			return null;
		}
	}

	/**
	 * Link an anonymous session to a Google account without losing progress.
	 */
	public async linkWithGoogle(): Promise<User | null> {
		this.error.set(null);
		this.successMessage.set(null);

		if (this.isNativeApp) {
			await this._openExternalGoogleLogin();
			return null;
		}

		const user = this._auth?.currentUser;
		if (!user) {
			return this.signInWithGoogle();
		}

		const provider = new GoogleAuthProvider();
		provider.setCustomParameters({ prompt: 'select_account' });

		try {
			const result = await linkWithPopup(user, provider);
			this.currentUser.set(result.user);
			this.successMessage.set('Акаунт успішно об’єднано з Google! Ваш прогрес збережено.');
			return result.user;
		} catch (err: unknown) {
			const authErr = err as { code?: string; message?: string };
			if (authErr?.code === 'auth/credential-already-in-use') {
				this.error.set(
					'Цей Google-акаунт уже зареєстровано. Виконуємо вхід до існуючого акаунту...',
				);
				try {
					const directResult = await signInWithPopup(this._auth!, provider);
					this.currentUser.set(directResult.user);
					return directResult.user;
				} catch (subErr) {
					console.error('Direct sign in after conflict failed:', subErr);
				}
			} else {
				const message = err instanceof Error ? err.message : 'Помилка зв’язування акаунту';
				this.error.set(message);
				console.error('Link with Google error:', err);
			}
			return null;
		}
	}

	/**
	 * Runs inside the external system browser on /login?nativeAuth=1:
	 * signs in via Google popup on user gesture (avoiding cross-origin redirect storage partitioning)
	 * and forwards the Google OAuth credential back to the native app via deep link.
	 */
	public async completeExternalGooglePopup(): Promise<void> {
		if (!isPlatformBrowser(this._platformId) || !this._auth) {
			return;
		}
		this.error.set(null);
		this.successMessage.set(null);

		try {
			const provider = new GoogleAuthProvider();
			provider.setCustomParameters({ prompt: 'select_account' });
			const result = await signInWithPopup(this._auth, provider);
			const oauthCred = GoogleAuthProvider.credentialFromResult(result);
			if (!this._handoffCredentialToApp(oauthCred)) {
				this.error.set('Не вдалося отримати Google-токен для повернення в додаток.');
			}
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : 'Помилка входу через Google';
			this.error.set(message);
			console.error('External Google popup error:', err);
		}
	}

	public registerBeforeSignOut(handler: () => Promise<void>): void {
		this._beforeSignOutHandlers.push(handler);
	}

	public async signOut(): Promise<void> {
		if (!this._auth) return;
		try {
			if (this._beforeSignOutHandlers.length > 0) {
				await Promise.race([
					Promise.allSettled(this._beforeSignOutHandlers.map((fn) => fn())),
					new Promise<void>((resolve) => setTimeout(resolve, 1500)),
				]);
			}
			await firebaseSignOut(this._auth);
			this.currentUser.set(null);
			this.successMessage.set(null);
			this.error.set(null);
		} catch (err) {
			console.error('Sign out error:', err);
		}
	}

	private async _openExternalGoogleLogin(): Promise<void> {
		this.isNativeGooglePending.set(true);
		try {
			await Browser.open({
				url: 'https://mysport.itkamianets.com/login?nativeAuth=1',
				presentationStyle: 'fullscreen',
			});
		} catch (err: unknown) {
			this.isNativeGooglePending.set(false);
			const message = err instanceof Error ? err.message : 'Не вдалося відкрити браузер Google';
			this.error.set(message);
			console.error('Browser open error:', err);
		}
	}

	private _handoffCredentialToApp(oauthCred: OAuthCredential | null): boolean {
		if (!oauthCred || (!oauthCred.idToken && !oauthCred.accessToken)) {
			return false;
		}

		const params = new URLSearchParams();
		if (oauthCred.idToken) {
			params.set('idToken', oauthCred.idToken);
		}
		if (oauthCred.accessToken) {
			params.set('accessToken', oauthCred.accessToken);
		}

		const deepLink = `${APP_AUTH_CALLBACK_URL}#${params.toString()}`;
		this.nativeAuthRedirectUrl.set(deepLink);
		window.location.href = deepLink;
		return true;
	}

	private async _handleAppUrlOpen(url: string): Promise<void> {
		if (!url.startsWith(APP_AUTH_CALLBACK_URL) || !this._auth) {
			return;
		}

		await Browser.close().catch(() => {});
		this.isNativeGooglePending.set(false);
		this.error.set(null);
		this.successMessage.set(null);

		const hashPart = url.includes('#') ? url.split('#')[1] ?? '' : '';
		const queryPart = url.includes('?') ? (url.split('?')[1] ?? '').split('#')[0] ?? '' : '';
		const params = new URLSearchParams(hashPart || queryPart);

		const idToken = params.get('idToken');
		const accessToken = params.get('accessToken');
		if (!idToken && !accessToken) {
			this.error.set('Не отримано токен авторизації від Google.');
			return;
		}

		const credential = GoogleAuthProvider.credential(idToken, accessToken);
		const current = this._auth.currentUser;

		try {
			if (current && current.isAnonymous) {
				try {
					const linked = await linkWithCredential(current, credential);
					this.currentUser.set(linked.user);
					this.successMessage.set(
						'Акаунт успішно об’єднано з Google! Ваш прогрес збережено.',
					);
				} catch (linkErr: unknown) {
					const authErr = linkErr as { code?: string };
					if (authErr?.code === 'auth/credential-already-in-use') {
						const signedIn = await signInWithCredential(this._auth, credential);
						this.currentUser.set(signedIn.user);
					} else {
						throw linkErr;
					}
				}
			} else {
				const signedIn = await signInWithCredential(this._auth, credential);
				this.currentUser.set(signedIn.user);
			}

			await this._router.navigate(['/profile']);
		} catch (err: unknown) {
			const message = err instanceof Error ? err.message : 'Помилка завершення входу Google';
			this.error.set(message);
			console.error('Native credential sign in error:', err);
		}
	}
}
