import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, effect, inject, signal, untracked } from '@angular/core';
import { LanguageService, TranslateService } from '@wawjs/ngx-translate';
import { ThemeService } from '@wawjs/ngx-ui';
import type { DocumentData, DocumentReference, Firestore, Unsubscribe } from 'firebase/firestore';
import { AthleteProfile, SavedWorkout } from '../../pages/training/training.model';
import {
	AthleteProfileService,
	createDefaultAthleteProfile,
	normalizeAthleteProfile,
} from './athlete-profile.service';
import { AuthService } from './auth.service';
import { WorkoutHistoryService, normalizeWorkouts } from './workout-history.service';

export const SYNC_META_STORAGE_KEY = 'mysport_sync_meta_v1';
const MAX_DELETED_WORKOUT_TOMBSTONES = 200;

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

export interface SyncPreferences {
	theme?: 'light' | 'dark';
	language?: 'ua' | 'en';
	updatedAt?: number;
}

export interface SyncMeta {
	ownerUid: string | null;
	ownerIsAnonymous: boolean;
	athleteUpdatedAt: number;
	workoutsUpdatedAt: number;
	deletedWorkoutIds: string[];
	preferencesUpdatedAt: number;
	lastSyncedAt: number | null;
}

interface RemoteUserSyncDoc {
	athleteProfile?: Partial<AthleteProfile>;
	athleteUpdatedAt?: number;
	workouts?: unknown[];
	deletedWorkoutIds?: unknown[];
	workoutsUpdatedAt?: number;
	preferences?: SyncPreferences;
	updatedAt?: number;
}

@Injectable({
	providedIn: 'root',
})
export class CloudSyncService {
	private readonly _platformId = inject(PLATFORM_ID);
	private readonly _authService = inject(AuthService);
	private readonly _athleteProfileService = inject(AthleteProfileService);
	private readonly _workoutHistoryService = inject(WorkoutHistoryService);
	private readonly _themeService = inject(ThemeService);
	private readonly _languageService = inject(LanguageService);
	private readonly _translateService = inject(TranslateService);

	private _meta: SyncMeta = this._loadMeta();
	private _activeUid: string | null = null;
	private _unsubscribeSnapshot: Unsubscribe | null = null;
	private _pushTimer: ReturnType<typeof setTimeout> | null = null;
	private _firestoreModulePromise: Promise<typeof import('firebase/firestore')> | null = null;
	private _db: Firestore | null = null;
	private _userRef: DocumentReference<DocumentData> | null = null;
	private _initialMergeDone = false;

	private _lastAthleteRev = this._athleteProfileService.localRevision();
	private _lastWorkoutsRev = this._workoutHistoryService.localRevision();
	private _lastObservedTheme: 'light' | 'dark' = this._normalizeTheme(this._themeService.mode());
	private _lastObservedLanguage: 'ua' | 'en' = this._normalizeLanguage(
		this._languageService.language(),
	);

	public readonly status = signal<CloudSyncStatus>('idle');
	public readonly error = signal<string | null>(null);
	public readonly lastSyncedAt = signal<number | null>(this._meta.lastSyncedAt);
	public readonly isSyncEnabled = computed(() => this._authService.isAuthenticated());

	constructor() {
		if (!isPlatformBrowser(this._platformId)) {
			return;
		}

		this._authService.registerBeforeSignOut(() => this.flushPendingPush());

		const onPageHide = () => {
			void this.flushPendingPush();
		};
		const onVisibilityChange = () => {
			if (document.visibilityState === 'hidden') {
				void this.flushPendingPush();
			}
		};
		window.addEventListener('pagehide', onPageHide);
		document.addEventListener('visibilitychange', onVisibilityChange);

		// Track auth transitions and start/stop real-time Firestore sync per user.
		effect(() => {
			const user = this._authService.currentUser();
			const uid = user?.uid ?? null;
			const isAnonymous = user?.isAnonymous ?? false;
			untracked(() => {
				void this._handleAuthChange(uid, isAnonymous);
			});
		});

		// Track local athlete profile changes (weight, height, supplements, abilities).
		effect(() => {
			const rev = this._athleteProfileService.localRevision();
			untracked(() => {
				if (rev > this._lastAthleteRev) {
					this._lastAthleteRev = rev;
					this._meta.athleteUpdatedAt = Date.now();
					this._persistMeta();
					this._schedulePush(450);
				}
			});
		});

		// Track local workout log additions / deletions.
		effect(() => {
			const rev = this._workoutHistoryService.localRevision();
			untracked(() => {
				if (rev > this._lastWorkoutsRev) {
					this._lastWorkoutsRev = rev;
					const newlyDeleted = this._workoutHistoryService.consumePendingDeletedIds();
					if (newlyDeleted.length > 0) {
						this._meta.deletedWorkoutIds = _mergeTombstones(
							this._meta.deletedWorkoutIds,
							newlyDeleted,
						);
					}
					const currentIds = new Set(
						this._workoutHistoryService.workouts().map((w) => w.id),
					);
					this._meta.deletedWorkoutIds = this._meta.deletedWorkoutIds.filter(
						(id) => !currentIds.has(id),
					);
					this._meta.workoutsUpdatedAt = Date.now();
					this._persistMeta();
					this._schedulePush(150);
				}
			});
		});

		// Track local UI theme / language changes made by the user.
		effect(() => {
			const theme = this._normalizeTheme(this._themeService.mode());
			const language = this._normalizeLanguage(this._languageService.language());
			untracked(() => {
				if (
					theme !== this._lastObservedTheme ||
					language !== this._lastObservedLanguage
				) {
					this._lastObservedTheme = theme;
					this._lastObservedLanguage = language;
					this._meta.preferencesUpdatedAt = Date.now();
					this._persistMeta();
					this._schedulePush(300);
				}
			});
		});
	}

	/**
	 * Immediately flushes any debounced pending cloud write before sign-out or app backgrounding.
	 */
	public async flushPendingPush(): Promise<void> {
		if (!isPlatformBrowser(this._platformId) || this._pushTimer === null || !this._activeUid) {
			return;
		}
		this._clearPushTimer();
		if (this._initialMergeDone) {
			await this._pushToCloud(this._activeUid);
		}
	}

	/**
	 * Manually fetches the latest cloud document, merges, pushes if needed, and refreshes listener.
	 */
	public async syncNow(): Promise<void> {
		if (!isPlatformBrowser(this._platformId)) {
			return;
		}
		const user = this._authService.currentUser();
		if (!user) {
			return;
		}

		this.status.set('syncing');
		this.error.set(null);

		try {
			const ref = await this._ensureUserDocRef(user.uid);
			if (!ref || this._activeUid !== user.uid) {
				return;
			}
			const { getDoc } = await this._loadFirestoreModule();
			const snap = await getDoc(ref);
			await this._reconcileWithRemote(user.uid, user.isAnonymous, snap.exists() ? snap.data() : null, true);

			if (!this._unsubscribeSnapshot) {
				await this._attachListener(user.uid, user.isAnonymous);
			}
		} catch (err: unknown) {
			this._handleSyncError(err);
		}
	}

	private async _handleAuthChange(uid: string | null, isAnonymous: boolean): Promise<void> {
		if (uid === this._activeUid && (!uid || this._unsubscribeSnapshot)) {
			return;
		}

		this._teardownListener();
		this._clearPushTimer();
		this._activeUid = uid;
		this._userRef = null;
		this._initialMergeDone = false;

		if (!uid) {
			this.status.set('idle');
			this.error.set(null);
			return;
		}

		await this._attachListener(uid, isAnonymous);
	}

	private async _attachListener(uid: string, isAnonymous: boolean): Promise<void> {
		this.status.set('syncing');
		this.error.set(null);

		try {
			const ref = await this._ensureUserDocRef(uid);
			if (!ref || this._activeUid !== uid) {
				return;
			}
			const { onSnapshot } = await this._loadFirestoreModule();
			if (this._activeUid !== uid) {
				return;
			}

			this._unsubscribeSnapshot = onSnapshot(
				ref,
				(snap) => {
					if (this._activeUid !== uid) {
						return;
					}
					if (this._initialMergeDone && snap.metadata.hasPendingWrites) {
						return;
					}
					void this._reconcileWithRemote(
						uid,
						isAnonymous,
						snap.exists() ? (snap.data() as RemoteUserSyncDoc) : null,
						!this._initialMergeDone,
					);
				},
				(err) => {
					if (this._activeUid !== uid) {
						return;
					}
					this._handleSyncError(err);
				},
			);
		} catch (err: unknown) {
			if (this._activeUid === uid) {
				this._handleSyncError(err);
			}
		}
	}

	private async _reconcileWithRemote(
		uid: string,
		isAnonymous: boolean,
		remote: RemoteUserSyncDoc | null,
		isInitialSync: boolean,
	): Promise<void> {
		const canMergeLocal =
			!isInitialSync ||
			this._meta.ownerUid === null ||
			this._meta.ownerUid === uid ||
			this._meta.ownerIsAnonymous;

		const localProfile = this._athleteProfileService.profile();
		const localWorkouts = this._workoutHistoryService.workouts();

		let shouldPush = false;

		if (!remote) {
			// New cloud document: preserve local guest/offline data if allowed, else start clean.
			if (!canMergeLocal) {
				const cleanProfile = createDefaultAthleteProfile();
				this._athleteProfileService.applySyncedProfile(cleanProfile);
				this._workoutHistoryService.applySyncedWorkouts([]);
				this._meta = {
					ownerUid: uid,
					ownerIsAnonymous: isAnonymous,
					athleteUpdatedAt: 0,
					workoutsUpdatedAt: 0,
					deletedWorkoutIds: [],
					preferencesUpdatedAt: 0,
					lastSyncedAt: Date.now(),
				};
			} else {
				this._meta.ownerUid = uid;
				this._meta.ownerIsAnonymous = isAnonymous;
			}
			shouldPush = true;
		} else {
			const remoteAthleteUpdatedAt = Number(remote.athleteUpdatedAt) || 0;
			const remoteWorkoutsUpdatedAt = Number(remote.workoutsUpdatedAt) || 0;
			const remoteDeleted = _sanitizeStringArray(remote.deletedWorkoutIds);
			const remoteWorkouts = normalizeWorkouts(remote.workouts);
			const remoteProfile = remote.athleteProfile
				? normalizeAthleteProfile(remote.athleteProfile)
				: null;
			const remotePrefs = remote.preferences;
			const remotePrefsUpdatedAt = Number(remotePrefs?.updatedAt) || 0;

			if (!canMergeLocal) {
				// Switched from another Google account: replace local snapshot cleanly with remote.
				const nextProfile = remoteProfile ?? createDefaultAthleteProfile();
				this._athleteProfileService.applySyncedProfile(nextProfile);
				this._workoutHistoryService.applySyncedWorkouts(
					_excludeDeletedWorkouts(remoteWorkouts, remoteDeleted),
				);
				await this._applyRemotePreferences(remotePrefs);

				this._meta = {
					ownerUid: uid,
					ownerIsAnonymous: isAnonymous,
					athleteUpdatedAt: remoteAthleteUpdatedAt,
					workoutsUpdatedAt: remoteWorkoutsUpdatedAt,
					deletedWorkoutIds: remoteDeleted,
					preferencesUpdatedAt: remotePrefsUpdatedAt,
					lastSyncedAt: Date.now(),
				};
			} else {
				// Bidirectional merge between local and cloud state.
				const mergedDeleted = _mergeTombstones(this._meta.deletedWorkoutIds, remoteDeleted);
				const deletedSet = new Set(mergedDeleted);
				const mergedWorkouts = _mergeWorkouts(remoteWorkouts, localWorkouts, deletedSet);

				if (!_workoutsEqual(mergedWorkouts, localWorkouts)) {
					this._workoutHistoryService.applySyncedWorkouts(mergedWorkouts);
				}

				if (
					!_workoutsEqual(mergedWorkouts, remoteWorkouts) ||
					mergedDeleted.length !== remoteDeleted.length ||
					this._meta.workoutsUpdatedAt > remoteWorkoutsUpdatedAt
				) {
					shouldPush = true;
				}

				if (remoteProfile) {
					if (this._meta.athleteUpdatedAt > remoteAthleteUpdatedAt) {
						shouldPush = true;
					} else {
						if (!_jsonEqual(remoteProfile, localProfile)) {
							this._athleteProfileService.applySyncedProfile(remoteProfile);
						}
						this._meta.athleteUpdatedAt = remoteAthleteUpdatedAt;
					}
				} else if (this._meta.athleteUpdatedAt > 0) {
					shouldPush = true;
				}

				if (remotePrefs && remotePrefsUpdatedAt > this._meta.preferencesUpdatedAt) {
					await this._applyRemotePreferences(remotePrefs);
					this._meta.preferencesUpdatedAt = remotePrefsUpdatedAt;
				} else if (this._meta.preferencesUpdatedAt > remotePrefsUpdatedAt) {
					shouldPush = true;
				}

				this._meta.ownerUid = uid;
				this._meta.ownerIsAnonymous = isAnonymous;
				this._meta.deletedWorkoutIds = mergedDeleted;
				this._meta.workoutsUpdatedAt = Math.max(
					this._meta.workoutsUpdatedAt,
					remoteWorkoutsUpdatedAt,
				);
			}
		}

		this._initialMergeDone = true;
		this._persistMeta();

		if (shouldPush) {
			await this._pushToCloud(uid);
		} else {
			this._meta.lastSyncedAt = Date.now();
			this._persistMeta();
			this.lastSyncedAt.set(this._meta.lastSyncedAt);
			this.status.set('synced');
			this.error.set(null);
		}
	}

	private _schedulePush(delayMs: number): void {
		if (!this._activeUid || !this._initialMergeDone) {
			return;
		}
		this._clearPushTimer();
		const targetUid = this._activeUid;
		this._pushTimer = setTimeout(() => {
			this._pushTimer = null;
			if (this._activeUid === targetUid) {
				void this._pushToCloud(targetUid);
			}
		}, delayMs);
	}

	private async _pushToCloud(uid: string): Promise<void> {
		if (this._activeUid !== uid) {
			return;
		}

		this.status.set('syncing');

		try {
			const ref = await this._ensureUserDocRef(uid);
			if (!ref || this._activeUid !== uid) {
				return;
			}

			const { setDoc } = await this._loadFirestoreModule();
			if (this._activeUid !== uid) {
				return;
			}

			const now = Date.now();
			const theme = this._normalizeTheme(this._themeService.mode());
			const language = this._normalizeLanguage(this._languageService.language());

			const payload: RemoteUserSyncDoc = {
				athleteProfile: this._athleteProfileService.profile(),
				athleteUpdatedAt: this._meta.athleteUpdatedAt,
				workouts: this._workoutHistoryService.workouts(),
				deletedWorkoutIds: this._meta.deletedWorkoutIds,
				workoutsUpdatedAt: this._meta.workoutsUpdatedAt,
				preferences: {
					theme,
					language,
					updatedAt: this._meta.preferencesUpdatedAt,
				},
				updatedAt: now,
			};

			await setDoc(ref, payload, { merge: true });

			if (this._activeUid !== uid) {
				return;
			}
			this._meta.lastSyncedAt = now;
			this._persistMeta();
			this.lastSyncedAt.set(now);
			this.status.set('synced');
			this.error.set(null);
		} catch (err: unknown) {
			if (this._activeUid === uid) {
				this._handleSyncError(err);
			}
		}
	}

	private async _applyRemotePreferences(prefs: SyncPreferences | undefined): Promise<void> {
		if (!prefs) {
			return;
		}

		const nextTheme = prefs.theme === 'dark' || prefs.theme === 'light' ? prefs.theme : null;
		if (nextTheme && nextTheme !== this._normalizeTheme(this._themeService.mode())) {
			this._lastObservedTheme = nextTheme;
			this._themeService.setMode(nextTheme);
		}

		const nextLang =
			prefs.language === 'ua' || prefs.language === 'en' ? prefs.language : null;
		if (nextLang && nextLang !== this._normalizeLanguage(this._languageService.language())) {
			this._lastObservedLanguage = nextLang;
			await this._translateService.setLanguage(nextLang);
			await this._languageService.setLanguage(nextLang);
		}
	}

	private async _ensureUserDocRef(uid: string): Promise<DocumentReference<DocumentData> | null> {
		if (this._userRef && this._activeUid === uid) {
			return this._userRef;
		}
		const app = this._authService.firebaseApp;
		if (!app) {
			return null;
		}
		const { doc, getFirestore } = await this._loadFirestoreModule();
		this._db ??= getFirestore(app);
		this._userRef = doc(this._db, 'users', uid);
		return this._userRef;
	}

	private _loadFirestoreModule(): Promise<typeof import('firebase/firestore')> {
		this._firestoreModulePromise ??= import('firebase/firestore');
		return this._firestoreModulePromise;
	}

	private _handleSyncError(err: unknown): void {
		const fbErr = err as { code?: string; message?: string };
		const code = fbErr?.code ?? '';

		if (code === 'unavailable' || code === 'failed-precondition') {
			this.status.set('offline');
			this.error.set('Немає зʼєднання з хмарою. Локальні зміни збережено й синхронізуються пізніше.');
		} else if (code === 'not-found') {
			this.status.set('error');
			this.error.set(
				'Базу даних Firestore (default) ще не створено у Firebase Console для проєкту mysport-65b51.',
			);
		} else if (code === 'permission-denied') {
			this.status.set('error');
			this.error.set(
				'Немає доступу до Firestore. Опублікуйте правила безпеки firestore.rules у Firebase Console.',
			);
		} else {
			this.status.set('error');
			this.error.set(fbErr?.message || 'Помилка синхронізації з хмарою.');
		}
		console.error('Cloud sync error:', err);
	}

	private _teardownListener(): void {
		if (this._unsubscribeSnapshot) {
			this._unsubscribeSnapshot();
			this._unsubscribeSnapshot = null;
		}
	}

	private _clearPushTimer(): void {
		if (this._pushTimer !== null) {
			clearTimeout(this._pushTimer);
			this._pushTimer = null;
		}
	}

	private _normalizeTheme(mode: string | null | undefined): 'light' | 'dark' {
		return mode === 'dark' ? 'dark' : 'light';
	}

	private _normalizeLanguage(lang: string | null | undefined): 'ua' | 'en' {
		return lang === 'en' ? 'en' : 'ua';
	}

	private _loadMeta(): SyncMeta {
		const defaults: SyncMeta = {
			ownerUid: null,
			ownerIsAnonymous: false,
			athleteUpdatedAt: 0,
			workoutsUpdatedAt: 0,
			deletedWorkoutIds: [],
			preferencesUpdatedAt: 0,
			lastSyncedAt: null,
		};

		if (!isPlatformBrowser(this._platformId)) {
			return defaults;
		}

		try {
			const raw = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
			if (!raw) {
				return defaults;
			}
			const parsed = JSON.parse(raw) as Partial<SyncMeta>;
			return {
				ownerUid: typeof parsed.ownerUid === 'string' ? parsed.ownerUid : null,
				ownerIsAnonymous: Boolean(parsed.ownerIsAnonymous),
				athleteUpdatedAt: Number(parsed.athleteUpdatedAt) || 0,
				workoutsUpdatedAt: Number(parsed.workoutsUpdatedAt) || 0,
				deletedWorkoutIds: _sanitizeStringArray(parsed.deletedWorkoutIds),
				preferencesUpdatedAt: Number(parsed.preferencesUpdatedAt) || 0,
				lastSyncedAt:
					typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
			};
		} catch {
			return defaults;
		}
	}

	private _persistMeta(): void {
		if (!isPlatformBrowser(this._platformId)) {
			return;
		}
		try {
			window.localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify(this._meta));
		} catch (err) {
			console.error('Failed to persist sync meta:', err);
		}
	}
}

function _sanitizeStringArray(raw: unknown): string[] {
	if (!Array.isArray(raw)) {
		return [];
	}
	return [...new Set(raw.filter((v): v is string => typeof v === 'string' && v.length > 0))].slice(
		-MAX_DELETED_WORKOUT_TOMBSTONES,
	);
}

function _mergeTombstones(existing: string[], incoming: string[]): string[] {
	return [...new Set([...existing, ...incoming])].slice(-MAX_DELETED_WORKOUT_TOMBSTONES);
}

function _excludeDeletedWorkouts(
	workouts: SavedWorkout[],
	deletedIds: string[],
): SavedWorkout[] {
	if (deletedIds.length === 0) {
		return workouts;
	}
	const deletedSet = new Set(deletedIds);
	return workouts.filter((w) => !deletedSet.has(w.id));
}

function _mergeWorkouts(
	remote: SavedWorkout[],
	local: SavedWorkout[],
	deletedSet: Set<string>,
): SavedWorkout[] {
	const merged = new Map<string, SavedWorkout>();
	for (const w of local) {
		if (!deletedSet.has(w.id)) {
			merged.set(w.id, w);
		}
	}
	for (const w of remote) {
		if (!deletedSet.has(w.id)) {
			merged.set(w.id, w);
		}
	}
	return normalizeWorkouts([...merged.values()]);
}

function _workoutsEqual(a: SavedWorkout[], b: SavedWorkout[]): boolean {
	if (a.length !== b.length) {
		return false;
	}
	return _jsonEqual(a, b);
}

function _jsonEqual(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}
