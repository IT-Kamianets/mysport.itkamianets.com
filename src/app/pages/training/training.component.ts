import { isPlatformBrowser } from '@angular/common';
import { Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '@wawjs/ngx-translate';
import { AppTranslatePipe } from '../../core/i18n/translate.pipe';
import { AthleteProfileService } from '../../core/services/athlete-profile.service';
import {
	computeRecoverySnapshot,
	evaluateExercise,
	evaluateWorkout,
} from './training-evaluator';
import {
	CalendarDay,
	EXERCISE_CATALOG,
	EXERCISE_MAP,
	ExerciseDefinition,
	LocalizedText,
	MUSCLE_GROUPS_ORDER,
	MUSCLE_GROUP_LABELS,
	MuscleGroup,
	QualityLevel,
	SavedWorkout,
	WorkoutExerciseEntry,
} from './training.model';

const STORAGE_KEY = 'mysport_workouts_v1';

@Component({
	selector: 'app-training',
	imports: [RouterLink, AppTranslatePipe],
	templateUrl: './training.component.html',
})
export class TrainingComponent {
	private readonly _languageService = inject(LanguageService);
	private readonly _platformId = inject(PLATFORM_ID);
	private readonly _athleteProfileService = inject(AthleteProfileService);

	protected readonly isEn = computed(() => this._languageService.language() === 'en');
	protected readonly athleteProfile = this._athleteProfileService.profile;
	protected readonly plannerOpen = signal(false);
	protected readonly statusMessage = signal<string | null>(null);

	protected readonly selectedDate = signal<string>(this._toDateStr(new Date()));
	protected readonly calendarMonth = signal<Date>(
		new Date(new Date().getFullYear(), new Date().getMonth(), 1),
	);

	protected readonly selectedGroup = signal<MuscleGroup | 'all'>('all');
	protected readonly muscleGroups = MUSCLE_GROUPS_ORDER;
	protected readonly muscleGroupLabels = MUSCLE_GROUP_LABELS;

	protected readonly selectedExercises = signal<WorkoutExerciseEntry[]>([]);
	protected readonly savedWorkouts = signal<SavedWorkout[]>(this._loadSavedWorkouts());

	protected readonly filteredExercises = computed(() => {
		const group = this.selectedGroup();
		const profile = this.athleteProfile();
		const list =
			group === 'all'
				? EXERCISE_CATALOG
				: EXERCISE_CATALOG.filter((ex) => ex.muscleGroup === group);

		return list.map((def) => ({
			def,
			ability: profile.abilities[def.id] ?? {
				weight: def.defaultWeight,
				reps: def.defaultReps,
				sets: def.defaultSets,
			},
		}));
	});

	protected readonly selectedExerciseIds = computed(
		() => new Set(this.selectedExercises().map((entry) => entry.exerciseId)),
	);

	protected readonly workoutDates = computed(
		() => new Set(this.savedWorkouts().map((workout) => workout.date)),
	);

	protected readonly recoverySnapshot = computed(() =>
		computeRecoverySnapshot(
			this.selectedDate(),
			this.savedWorkouts(),
			this.athleteProfile(),
		),
	);

	protected readonly evaluatedExercises = computed(() => {
		const profile = this.athleteProfile();
		const recovery = this.recoverySnapshot();
		const workouts = this.savedWorkouts();
		return this.selectedExercises().map((entry) => ({
			entry,
			definition: EXERCISE_MAP[entry.exerciseId],
			assessment: evaluateExercise(entry, profile, recovery, workouts),
		}));
	});

	protected readonly workoutAssessment = computed(() =>
		evaluateWorkout(
			this.selectedExercises(),
			this.athleteProfile(),
			this.selectedDate(),
			this.savedWorkouts(),
		),
	);

	protected readonly weekdayLabels = computed(() =>
		this.isEn()
			? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
			: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'],
	);

	protected readonly calendarMonthLabel = computed(() => {
		const date = this.calendarMonth();
		const locale = this.isEn() ? 'en-US' : 'uk-UA';
		return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(date);
	});

	protected readonly calendarDays = computed<CalendarDay[]>(() => {
		const monthStart = this.calendarMonth();
		const year = monthStart.getFullYear();
		const month = monthStart.getMonth();
		const todayStr = this._toDateStr(new Date());

		const firstWeekday = (monthStart.getDay() + 6) % 7;
		const gridStart = new Date(year, month, 1 - firstWeekday);

		const days: CalendarDay[] = [];
		for (let i = 0; i < 42; i++) {
			const current = new Date(
				gridStart.getFullYear(),
				gridStart.getMonth(),
				gridStart.getDate() + i,
			);
			const dateStr = this._toDateStr(current);
			days.push({
				dateStr,
				day: current.getDate(),
				inCurrentMonth: current.getMonth() === month,
				isToday: dateStr === todayStr,
			});
		}
		return days;
	});

	protected t(text: LocalizedText): string {
		return this.isEn() ? text.en : text.ua;
	}

	protected togglePlanner(): void {
		this.plannerOpen.update((open) => !open);
	}

	protected changeMonth(delta: number): void {
		const current = this.calendarMonth();
		this.calendarMonth.set(new Date(current.getFullYear(), current.getMonth() + delta, 1));
	}

	protected selectDate(dateStr: string): void {
		this.selectedDate.set(dateStr);
		const [year, month] = dateStr.split('-').map(Number);
		if (year && month) {
			this.calendarMonth.set(new Date(year, month - 1, 1));
		}
	}

	protected addExercise(def: ExerciseDefinition): void {
		const ability = this._athleteProfileService.getAbility(def.id);
		const entry: WorkoutExerciseEntry = {
			uid: `${def.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
			exerciseId: def.id,
			weight: ability.weight,
			reps: ability.reps,
			sets: ability.sets,
		};
		this.selectedExercises.update((list) => [...list, entry]);
	}

	protected removeExercise(uid: string): void {
		this.selectedExercises.update((list) => list.filter((item) => item.uid !== uid));
	}

	protected clearCurrentWorkout(): void {
		this.selectedExercises.set([]);
	}

	protected updateEntryField(
		uid: string,
		field: 'weight' | 'reps' | 'sets',
		event: Event,
	): void {
		const rawValue = (event.target as HTMLInputElement).value;
		const parsed = rawValue === '' ? 0 : Number(rawValue);
		const safeValue = Number.isNaN(parsed) ? 0 : parsed;

		this.selectedExercises.update((list) =>
			list.map((item) => (item.uid === uid ? { ...item, [field]: safeValue } : item)),
		);
	}

	protected saveWorkout(): void {
		const entries = this.selectedExercises();
		if (entries.length === 0) {
			return;
		}

		const assessment = this.workoutAssessment();
		const workout: SavedWorkout = {
			id: `w-${Date.now()}`,
			date: this.selectedDate(),
			exercises: entries.map((item) => ({ ...item })),
			score: assessment.score,
			level: assessment.level,
			totalVolumeKg: assessment.totalVolumeKg,
			totalSets: assessment.totalSets,
			createdAt: new Date().toISOString(),
		};

		const updated = [workout, ...this.savedWorkouts()].sort((a, b) =>
			b.date.localeCompare(a.date),
		);
		this.savedWorkouts.set(updated);
		this._persistWorkouts(updated);

		this.selectedExercises.set([]);
		this.plannerOpen.set(false);
		this._flashStatus(
			this.isEn()
				? `Workout for ${this.formatReadableDate(workout.date)} saved!`
				: `Тренування на ${this.formatReadableDate(workout.date)} збережено!`,
		);
	}

	protected loadWorkoutIntoPlanner(workout: SavedWorkout): void {
		this.selectDate(workout.date);
		this.selectedExercises.set(workout.exercises.map((item) => ({ ...item })));
		this.plannerOpen.set(true);
	}

	protected deleteWorkout(id: string): void {
		const updated = this.savedWorkouts().filter((w) => w.id !== id);
		this.savedWorkouts.set(updated);
		this._persistWorkouts(updated);
	}

	protected exerciseName(exerciseId: string): string {
		const def = EXERCISE_MAP[exerciseId];
		return def ? this.t(def.name) : exerciseId;
	}

	protected formatReadableDate(dateStr: string): string {
		const parts = dateStr.split('-').map(Number);
		if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
			return dateStr;
		}
		const [year, month, day] = parts;
		const date = new Date(year!, month! - 1, day!);
		const locale = this.isEn() ? 'en-US' : 'uk-UA';
		return new Intl.DateTimeFormat(locale, {
			day: 'numeric',
			month: 'long',
			year: 'numeric',
		}).format(date);
	}

	protected levelIcon(level: QualityLevel): string {
		switch (level) {
			case 'good':
				return 'check_circle';
			case 'warning':
				return 'warning';
			case 'bad':
				return 'error';
			default:
				return 'info';
		}
	}

	protected levelTextColor(level: QualityLevel): string {
		switch (level) {
			case 'good':
				return '#10b981';
			case 'warning':
				return '#f59e0b';
			case 'bad':
				return '#ef4444';
			default:
				return 'var(--c-primary)';
		}
	}

	protected levelBadgeBg(level: QualityLevel): string {
		switch (level) {
			case 'good':
				return 'rgba(16, 185, 129, 0.14)';
			case 'warning':
				return 'rgba(245, 158, 11, 0.14)';
			case 'bad':
				return 'rgba(239, 68, 68, 0.14)';
			default:
				return 'var(--c-bg-tertiary)';
		}
	}

	protected levelBorderColor(level: QualityLevel): string {
		switch (level) {
			case 'good':
				return 'rgba(16, 185, 129, 0.5)';
			case 'warning':
				return 'rgba(245, 158, 11, 0.6)';
			case 'bad':
				return 'rgba(239, 68, 68, 0.7)';
			default:
				return 'var(--c-border)';
		}
	}

	private _toDateStr(date: Date): string {
		const y = date.getFullYear();
		const m = String(date.getMonth() + 1).padStart(2, '0');
		const d = String(date.getDate()).padStart(2, '0');
		return `${y}-${m}-${d}`;
	}

	private _loadSavedWorkouts(): SavedWorkout[] {
		if (!isPlatformBrowser(this._platformId)) {
			return [];
		}
		try {
			const raw = window.localStorage.getItem(STORAGE_KEY);
			if (!raw) return [];
			const parsed = JSON.parse(raw);
			return Array.isArray(parsed) ? (parsed as SavedWorkout[]) : [];
		} catch {
			return [];
		}
	}

	private _persistWorkouts(workouts: SavedWorkout[]): void {
		if (!isPlatformBrowser(this._platformId)) {
			return;
		}
		try {
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workouts));
		} catch (error) {
			console.error(error);
		}
	}

	private _flashStatus(message: string): void {
		this.statusMessage.set(message);
		if (isPlatformBrowser(this._platformId)) {
			setTimeout(() => this.statusMessage.set(null), 3500);
		}
	}
}
