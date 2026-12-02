import { NgOptimizedImage } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService, TranslateService } from '@wawjs/ngx-translate';
import { ThemeService } from '@wawjs/ngx-ui';
import { AppTranslatePipe } from '../../core/i18n/translate.pipe';
import {
	AthleteProfileService,
	calculateBmi,
} from '../../core/services/athlete-profile.service';
import { AuthService } from '../../core/services/auth.service';
import { estimateOneRepMax } from '../training/training-evaluator';
import {
	EXERCISE_CATALOG,
	LocalizedText,
	MUSCLE_GROUPS_ORDER,
	MUSCLE_GROUP_LABELS,
	MuscleGroup,
	SUPPLEMENTS_CATALOG,
	SupplementId,
} from '../training/training.model';

@Component({
	selector: 'app-settings',
	imports: [RouterLink, NgOptimizedImage, AppTranslatePipe],
	templateUrl: './settings.component.html',
})
export class SettingsComponent {
	protected readonly authService = inject(AuthService);
	protected readonly athleteProfileService = inject(AthleteProfileService);
	private readonly _themeService = inject(ThemeService);
	private readonly _languageService = inject(LanguageService);
	private readonly _translateService = inject(TranslateService);

	protected readonly mode = computed(() => this._themeService.mode() ?? 'light');
	protected readonly activeLanguage = this._languageService.language;
	protected readonly density = signal<'comfortable' | 'compact'>('comfortable');
	protected readonly cacheClearedMessage = signal<string | null>(null);

	protected readonly athleteProfile = this.athleteProfileService.profile;
	protected readonly selectedMuscleGroup = signal<MuscleGroup | 'all'>('all');
	protected readonly muscleGroups = MUSCLE_GROUPS_ORDER;
	protected readonly muscleGroupLabels = MUSCLE_GROUP_LABELS;
	protected readonly supplementsCatalog = SUPPLEMENTS_CATALOG;

	protected readonly bmi = computed(() => {
		const p = this.athleteProfile();
		return calculateBmi(p.bodyWeightKg, p.heightCm);
	});

	protected readonly abilityRows = computed(() => {
		const group = this.selectedMuscleGroup();
		const profile = this.athleteProfile();
		const filtered =
			group === 'all'
				? EXERCISE_CATALOG
				: EXERCISE_CATALOG.filter((ex) => ex.muscleGroup === group);

		return filtered.map((def) => {
			const ability = profile.abilities[def.id] ?? {
				weight: def.defaultWeight,
				reps: def.defaultReps,
				sets: def.defaultSets,
			};
			const effectiveWeight =
				def.allowsZeroWeight && def.category === 'bodyweight'
					? profile.bodyWeightKg + ability.weight
					: ability.weight;
			const est1Rm = Math.round(estimateOneRepMax(effectiveWeight, ability.reps) * 10) / 10;

			return {
				def,
				ability,
				est1Rm,
			};
		});
	});

	protected readonly settings = signal({
		rememberSession: true,
		weightUnit: 'kg' as 'kg' | 'lbs',
		restTimerSeconds: 60,
		soundCues: true,
		autoAdvance: true,
		workoutReminders: true,
		weeklySummary: false,
	});

	protected t(text: LocalizedText): string {
		return this.activeLanguage() === 'en' ? text.en : text.ua;
	}

	protected updateBodyWeight(event: Event): void {
		const val = Number((event.target as HTMLInputElement).value);
		if (!Number.isNaN(val) && val > 0) {
			this.athleteProfileService.updateBodyMetrics(val, this.athleteProfile().heightCm);
		}
	}

	protected updateHeight(event: Event): void {
		const val = Number((event.target as HTMLInputElement).value);
		if (!Number.isNaN(val) && val > 0) {
			this.athleteProfileService.updateBodyMetrics(this.athleteProfile().bodyWeightKg, val);
		}
	}

	protected recalculateAbilities(): void {
		this.athleteProfileService.recalculateAbilitiesFromBody();
		this._showStatus(
			this.activeLanguage() === 'en'
				? 'Exercise baselines scaled to your body weight & height!'
				: 'Базові норми вправ перераховано під твою вагу та зріст!',
		);
	}

	protected hasSupplement(id: SupplementId): boolean {
		return this.athleteProfile().supplements.includes(id);
	}

	protected toggleSupplement(id: SupplementId): void {
		this.athleteProfileService.toggleSupplement(id);
	}

	protected updateExerciseAbility(
		exerciseId: string,
		field: 'weight' | 'reps' | 'sets',
		event: Event,
	): void {
		const raw = (event.target as HTMLInputElement).value;
		const parsed = raw === '' ? 0 : Number(raw);
		if (Number.isNaN(parsed)) {
			return;
		}
		this.athleteProfileService.updateAbility(exerciseId, { [field]: parsed });
	}

	protected setTheme(mode: 'light' | 'dark'): void {
		this._themeService.setMode(mode);
	}

	protected async setLanguage(code: string): Promise<void> {
		await this._translateService.setLanguage(code);
		await this._languageService.setLanguage(code);
	}

	protected setDensity(density: 'comfortable' | 'compact'): void {
		this.density.set(density);
		document.documentElement.setAttribute('data-density', density);
	}

	protected setWeightUnit(unit: 'kg' | 'lbs'): void {
		this.settings.update((s) => ({ ...s, weightUnit: unit }));
	}

	protected setRestTimer(seconds: number): void {
		this.settings.update((s) => ({ ...s, restTimerSeconds: seconds }));
	}

	protected toggleSetting(
		key: 'rememberSession' | 'soundCues' | 'autoAdvance' | 'workoutReminders' | 'weeklySummary',
	): void {
		this.settings.update((s) => ({ ...s, [key]: !s[key] }));
	}

	protected async linkGoogleAccount(): Promise<void> {
		await this.authService.linkWithGoogle();
	}

	protected clearLocalCache(): void {
		try {
			if (typeof window !== 'undefined' && window.localStorage) {
				const keysToKeep = [
					'app-mode',
					'app-language',
					'mysport_athlete_profile_v1',
					'mysport_workouts_v1',
				];
				for (let i = window.localStorage.length - 1; i >= 0; i--) {
					const k = window.localStorage.key(i);
					if (k && !keysToKeep.includes(k)) {
						window.localStorage.removeItem(k);
					}
				}
			}
			this._showStatus(
				this.activeLanguage() === 'en'
					? 'Cache cleared successfully!'
					: 'Кеш успішно очищено!',
			);
		} catch (e) {
			console.error(e);
		}
	}

	private _showStatus(message: string): void {
		this.cacheClearedMessage.set(message);
		setTimeout(() => this.cacheClearedMessage.set(null), 3000);
	}
}
