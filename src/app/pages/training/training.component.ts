import { isPlatformBrowser } from '@angular/common';
import { Component, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '@wawjs/ngx-translate';
import { AppTranslatePipe } from '../../core/i18n/translate.pipe';
import { AthleteProfileService } from '../../core/services/athlete-profile.service';
import { WorkoutHistoryService } from '../../core/services/workout-history.service';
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

@Component({
	selector: 'app-training',
	imports: [RouterLink, AppTranslatePipe],
	templateUrl: './training.component.html',
})
export class TrainingComponent {
	private readonly _languageService = inject(LanguageService);
	private readonly _platformId = inject(PLATFORM_ID);
	private readonly _athleteProfileService = inject(AthleteProfileService);
	private readonly _workoutHistoryService = inject(WorkoutHistoryService);

	protected readonly isEn = computed(() => this._languageService.language() === 'en');
	protected readonly athleteProfile = this._athleteProfileService.profile;
	protected readonly plannerOpen = signal(false);
	protected readonly editingWorkoutId = signal<string | null>(null);
	private readonly _editingWorkoutCreatedAt = signal<string | null>(null);
	protected readonly statusMessage = signal<string | null>(null);

	protected readonly selectedDate = signal<string>(this._toDateStr(new Date()));
	protected readonly calendarMonth = signal<Date>(
		new Date(new Date().getFullYear(), new Date().getMonth(), 1),
	);

	protected readonly selectedGroup = signal<MuscleGroup | 'all'>('all');
	protected readonly muscleGroups = MUSCLE_GROUPS_ORDER;
	protected readonly muscleGroupLabels = MUSCLE_GROUP_LABELS;

	protected readonly selectedExercises = signal<WorkoutExerciseEntry[]>([]);
	protected readonly savedWorkouts = this._workoutHistoryService.workouts;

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

	protected readonly workoutsForRecovery = computed(() => {
		const editingId = this.editingWorkoutId();
		const all = this.savedWorkouts();
		return editingId ? all.filter((workout) => workout.id !== editingId) : all;
	});

	protected readonly recoverySnapshot = computed(() =>
		computeRecoverySnapshot(
			this.selectedDate(),
			this.workoutsForRecovery(),
			this.athleteProfile(),
		),
	);

	protected readonly evaluatedExercises = computed(() => {
		const profile = this.athleteProfile();
		const recovery = this.recoverySnapshot();
		const workouts = this.workoutsForRecovery();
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
			this.workoutsForRecovery(),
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
		this.editingWorkoutId.set(null);
		this._editingWorkoutCreatedAt.set(null);
	}

	protected updateEntryField(
		uid: string,
		field: 'weight' | 'reps' | 'sets',
		event: Event,
	): void {
		const rawValue = (event.target as HTMLInputElement).value;
		if (rawValue === '') {
			this.selectedExercises.update((list) =>
				list.map((item) => (item.uid === uid ? { ...item, [field]: 0 } : item)),
			);
			return;
		}
		const parsed = Number(rawValue);
		const safeValue = _clampEntryField(field, Number.isNaN(parsed) ? 0 : parsed, false);

		this.selectedExercises.update((list) =>
			list.map((item) => (item.uid === uid ? { ...item, [field]: safeValue } : item)),
		);
	}

	protected normalizeEntryField(
		uid: string,
		field: 'weight' | 'reps' | 'sets',
		event: Event,
	): void {
		const input = event.target as HTMLInputElement;
		const parsed = Number(input.value);
		const safeValue = _clampEntryField(field, Number.isNaN(parsed) ? 0 : parsed, true);
		input.value = String(safeValue);

		this.selectedExercises.update((list) =>
			list.map((item) => (item.uid === uid ? { ...item, [field]: safeValue } : item)),
		);
	}

	protected saveWorkout(): void {
		const entries = this.selectedExercises();
		if (entries.length === 0) {
			return;
		}

		const editingId = this.editingWorkoutId();
		const sanitizedEntries = entries.map((item) => ({
			...item,
			weight: _clampEntryField('weight', Number(item.weight) || 0, true),
			reps: _clampEntryField('reps', Number(item.reps) || 1, true),
			sets: _clampEntryField('sets', Number(item.sets) || 1, true),
		}));

		const assessment = evaluateWorkout(
			sanitizedEntries,
			this.athleteProfile(),
			this.selectedDate(),
			this.workoutsForRecovery(),
		);
		const workout: SavedWorkout = {
			id: editingId ?? `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
			date: this.selectedDate(),
			exercises: sanitizedEntries,
			score: assessment.score,
			level: assessment.level,
			totalVolumeKg: assessment.totalVolumeKg,
			totalSets: assessment.totalSets,
			createdAt: this._editingWorkoutCreatedAt() ?? new Date().toISOString(),
		};

		this._workoutHistoryService.addWorkout(workout);

		this.selectedExercises.set([]);
		this.editingWorkoutId.set(null);
		this._editingWorkoutCreatedAt.set(null);
		this.plannerOpen.set(false);
		this._flashStatus(
			this.isEn()
				? `Workout for ${this.formatReadableDate(workout.date)} ${editingId ? 'updated' : 'saved'}!`
				: `Тренування на ${this.formatReadableDate(workout.date)} ${editingId ? 'оновлено' : 'збережено'}!`,
		);
	}

	protected loadWorkoutIntoPlanner(workout: SavedWorkout): void {
		this.editingWorkoutId.set(workout.id);
		this._editingWorkoutCreatedAt.set(workout.createdAt);
		this.selectDate(workout.date);
		this.selectedExercises.set(workout.exercises.map((item) => ({ ...item })));
		this.plannerOpen.set(true);
		if (isPlatformBrowser(this._platformId)) {
			window.scrollTo({ top: 0, behavior: 'smooth' });
		}
	}

	protected deleteWorkout(id: string): void {
		if (this.editingWorkoutId() === id) {
			this.editingWorkoutId.set(null);
			this._editingWorkoutCreatedAt.set(null);
		}
		this._workoutHistoryService.deleteWorkout(id);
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

	private _flashStatus(message: string): void {
		this.statusMessage.set(message);
		if (isPlatformBrowser(this._platformId)) {
			setTimeout(() => this.statusMessage.set(null), 3500);
		}
	}
}

function _clampEntryField(
	field: 'weight' | 'reps' | 'sets',
	value: number,
	enforceMinPositive: boolean,
): number {
	if (field === 'weight') {
		return Math.max(0, Math.min(500, Math.round(value * 10) / 10));
	}
	const max = field === 'sets' ? 20 : 100;
	const min = enforceMinPositive ? 1 : 0;
	return Math.max(min, Math.min(max, Math.round(value)));
}
