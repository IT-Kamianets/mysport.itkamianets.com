import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '@wawjs/ngx-translate';
import { AppTranslatePipe } from '../../core/i18n/translate.pipe';
import { AthleteProfileService } from '../../core/services/athlete-profile.service';
import { AuthService } from '../../core/services/auth.service';
import { CloudSyncService } from '../../core/services/cloud-sync.service';
import { WorkoutHistoryService } from '../../core/services/workout-history.service';

interface StatCard {
	icon: string;
	value: string;
	labelKey: string;
	subtext?: string;
}

@Component({
	selector: 'app-profile',
	imports: [RouterLink, AppTranslatePipe],
	templateUrl: './profile.component.html',
	styleUrl: './profile.component.scss',
})
export class ProfileComponent {
	protected readonly authService = inject(AuthService);
	protected readonly cloudSyncService = inject(CloudSyncService);
	private readonly _languageService = inject(LanguageService);
	private readonly _workoutHistoryService = inject(WorkoutHistoryService);
	private readonly _athleteProfileService = inject(AthleteProfileService);

	protected readonly isLinking = signal(false);
	protected readonly isEn = computed(() => this._languageService.language() === 'en');
	protected readonly athleteProfile = this._athleteProfileService.profile;
	protected readonly bestLifts = this._workoutHistoryService.bestPowerliftingLifts;

	protected readonly ranks = computed(() =>
		this._workoutHistoryService.computeRanks(this.athleteProfile().bodyWeightKg),
	);

	protected readonly unlockedRanksCount = computed(
		() => this.ranks().filter((rank) => rank.unlocked).length,
	);

	protected readonly highestRankCode = computed(() => {
		const unlocked = this.ranks().filter((rank) => rank.unlocked);
		return unlocked.length > 0 ? unlocked[unlocked.length - 1]!.code : null;
	});

	protected readonly stats = computed<StatCard[]>(() => {
		const en = this.isEn();
		const total = this._workoutHistoryService.totalWorkouts();
		const currentStreak = this._workoutHistoryService.currentStreak();
		const bestStreak = this._workoutHistoryService.bestStreak();
		const unlocked = this.unlockedRanksCount();
		const highest = this.highestRankCode();

		return [
			{
				icon: 'fitness_center',
				value: String(total),
				labelKey: 'Тренування',
				subtext: en
					? `${this.bestLifts().total} kg 3-lift total`
					: `Сума 3-борства: ${this.bestLifts().total} кг`,
			},
			{
				icon: 'emoji_events',
				value: `${unlocked} / 3`,
				labelKey: 'Досягнення',
				subtext: highest
					? en
						? `Current rank: ${highest}`
						: `Звання: ${highest}`
					: en
						? 'КМС · МС · МСМК'
						: 'КМС · МС · МСМК',
			},
			{
				icon: 'local_fire_department',
				value: String(currentStreak),
				labelKey: 'Днів підряд',
				subtext:
					bestStreak > 0
						? en
							? `Best streak: ${bestStreak} d`
							: `Рекорд: ${bestStreak} дн.`
						: en
							? 'Log daily workouts'
							: 'Додавай щоденні тренування',
			},
		];
	});

	protected async handleLinkGoogle(): Promise<void> {
		this.isLinking.set(true);
		try {
			await this.authService.linkWithGoogle();
		} finally {
			this.isLinking.set(false);
		}
	}

	protected async handleManualSync(): Promise<void> {
		await this.cloudSyncService.syncNow();
	}
}
