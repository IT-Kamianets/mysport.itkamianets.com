import { isPlatformBrowser } from '@angular/common';
import { computed, inject, PLATFORM_ID, Service, signal } from '@angular/core';
import { estimateOneRepMax } from '../../pages/training/training-evaluator';
import { SavedWorkout } from '../../pages/training/training.model';

const STORAGE_KEY = 'mysport_workouts_v1';

export type SportRankId = 'kms' | 'ms' | 'msmk';

export interface SportRankProgress {
	id: SportRankId;
	code: string;
	titleUa: string;
	titleEn: string;
	targetTotalKg: number;
	targetSquatKg: number;
	targetBenchKg: number;
	targetDeadliftKg: number;
	currentTotalKg: number;
	progressPct: number;
	unlocked: boolean;
	remainingKg: number;
}

@Service()
export class WorkoutHistoryService {
	private readonly _platformId = inject(PLATFORM_ID);
	private readonly _pendingDeletedIds = new Set<string>();

	readonly workouts = signal<SavedWorkout[]>(this._load());
	readonly localRevision = signal(0);

	readonly totalWorkouts = computed(() => this.workouts().length);

	readonly streaks = computed(() => _calculateStreaks(this.workouts()));

	readonly currentStreak = computed(() => this.streaks().current);

	readonly bestStreak = computed(() => this.streaks().best);

	readonly bestPowerliftingLifts = computed(() => {
		let squat = 0;
		let bench = 0;
		let deadlift = 0;

		for (const workout of this.workouts()) {
			for (const ex of workout.exercises) {
				const est = Math.round(estimateOneRepMax(ex.weight, ex.reps) * 10) / 10;
				if (ex.exerciseId === 'squat') {
					squat = Math.max(squat, est);
				} else if (ex.exerciseId === 'bench-press') {
					bench = Math.max(bench, est);
				} else if (ex.exerciseId === 'deadlift') {
					deadlift = Math.max(deadlift, est);
				}
			}
		}

		return {
			squat,
			bench,
			deadlift,
			total: Math.round((squat + bench + deadlift) * 10) / 10,
		};
	});

	addWorkout(workout: SavedWorkout): void {
		this._pendingDeletedIds.delete(workout.id);
		const updated = normalizeWorkouts([workout, ...this.workouts().filter((w) => w.id !== workout.id)]);
		this.workouts.set(updated);
		this._persist(updated);
		this.localRevision.update((rev) => rev + 1);
	}

	deleteWorkout(id: string): void {
		this._pendingDeletedIds.add(id);
		const updated = this.workouts().filter((w) => w.id !== id);
		this.workouts.set(updated);
		this._persist(updated);
		this.localRevision.update((rev) => rev + 1);
	}

	consumePendingDeletedIds(): string[] {
		const ids = [...this._pendingDeletedIds];
		this._pendingDeletedIds.clear();
		return ids;
	}

	applySyncedWorkouts(workouts: unknown): void {
		const normalized = normalizeWorkouts(workouts);
		this.workouts.set(normalized);
		this._persist(normalized);
	}

	computeRanks(bodyWeightKg: number): SportRankProgress[] {
		const effectiveBw = 75 * Math.pow(Math.max(45, bodyWeightKg) / 75, 0.67);
		const lifts = this.bestPowerliftingLifts();
		const currentTotal = lifts.total;

		const specs: {
			id: SportRankId;
			code: string;
			titleUa: string;
			titleEn: string;
			multiplier: number;
		}[] = [
			{
				id: 'kms',
				code: 'КМС',
				titleUa: 'Кандидат у майстри спорту',
				titleEn: 'Candidate for Master of Sport (CMS)',
				multiplier: 6.8,
			},
			{
				id: 'ms',
				code: 'МС',
				titleUa: 'Майстер спорту',
				titleEn: 'Master of Sport (MS)',
				multiplier: 7.8,
			},
			{
				id: 'msmk',
				code: 'МСМК',
				titleUa: 'Майстер спорту міжнародного класу',
				titleEn: 'Master of Sport International Class (MSIC)',
				multiplier: 8.9,
			},
		];

		return specs.map((spec) => {
			const targetTotalKg = Math.round((effectiveBw * spec.multiplier) / 2.5) * 2.5;
			const targetSquatKg = Math.round((targetTotalKg * 0.355) / 2.5) * 2.5;
			const targetBenchKg = Math.round((targetTotalKg * 0.25) / 2.5) * 2.5;
			const targetDeadliftKg = Math.round((targetTotalKg * 0.395) / 2.5) * 2.5;
			const progressPct = Math.min(
				100,
				Math.round((currentTotal / Math.max(1, targetTotalKg)) * 100),
			);
			const unlocked = currentTotal >= targetTotalKg;
			const remainingKg = Math.max(0, Math.round((targetTotalKg - currentTotal) * 10) / 10);

			return {
				id: spec.id,
				code: spec.code,
				titleUa: spec.titleUa,
				titleEn: spec.titleEn,
				targetTotalKg,
				targetSquatKg,
				targetBenchKg,
				targetDeadliftKg,
				currentTotalKg: currentTotal,
				progressPct,
				unlocked,
				remainingKg,
			};
		});
	}

	private _load(): SavedWorkout[] {
		if (!isPlatformBrowser(this._platformId)) {
			return [];
		}
		try {
			const raw = window.localStorage.getItem(STORAGE_KEY);
			if (!raw) return [];
			return normalizeWorkouts(JSON.parse(raw));
		} catch {
			return [];
		}
	}

	private _persist(workouts: SavedWorkout[]): void {
		if (!isPlatformBrowser(this._platformId)) {
			return;
		}
		try {
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workouts));
		} catch (error) {
			console.error(error);
		}
	}
}

function _calculateStreaks(workouts: SavedWorkout[]): { current: number; best: number } {
	if (workouts.length === 0) {
		return { current: 0, best: 0 };
	}

	const uniqueDates = [...new Set(workouts.map((w) => w.date))].sort();
	const dateSet = new Set(uniqueDates);

	let best = 0;
	let run = 0;
	let prevUtc: number | null = null;

	for (const dateStr of uniqueDates) {
		const utc = _toUtcMs(dateStr);
		if (utc === null) continue;

		if (prevUtc !== null && Math.round((utc - prevUtc) / 86_400_000) === 1) {
			run++;
		} else {
			run = 1;
		}
		best = Math.max(best, run);
		prevUtc = utc;
	}

	const now = new Date();
	const todayStr = _formatLocalDate(now);
	const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
	const yesterdayStr = _formatLocalDate(yesterday);

	let anchorStr: string | null = null;
	if (dateSet.has(todayStr)) {
		anchorStr = todayStr;
	} else if (dateSet.has(yesterdayStr)) {
		anchorStr = yesterdayStr;
	}

	if (!anchorStr) {
		return { current: 0, best };
	}

	let current = 0;
	let cursorMs = _toUtcMs(anchorStr);
	while (cursorMs !== null && dateSet.has(_formatUtcDate(cursorMs))) {
		current++;
		cursorMs -= 86_400_000;
	}

	return { current, best };
}

function _toUtcMs(dateStr: string): number | null {
	const [y, m, d] = dateStr.split('-').map(Number);
	if (!y || !m || !d) return null;
	return Date.UTC(y, m - 1, d);
}

function _formatLocalDate(date: Date): string {
	const y = date.getFullYear();
	const m = String(date.getMonth() + 1).padStart(2, '0');
	const d = String(date.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

function _formatUtcDate(utcMs: number): string {
	const date = new Date(utcMs);
	const y = date.getUTCFullYear();
	const m = String(date.getUTCMonth() + 1).padStart(2, '0');
	const d = String(date.getUTCDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

export function normalizeWorkouts(raw: unknown): SavedWorkout[] {
	if (!Array.isArray(raw)) {
		return [];
	}

	const byId = new Map<string, SavedWorkout>();
	for (const item of raw) {
		if (!item || typeof item !== 'object') continue;
		const w = item as Partial<SavedWorkout>;
		if (typeof w.id !== 'string' || !w.id || typeof w.date !== 'string' || !Array.isArray(w.exercises)) {
			continue;
		}
		byId.set(w.id, {
			id: w.id,
			date: w.date,
			exercises: w.exercises.map((ex) => ({
				uid: String(ex.uid ?? `${ex.exerciseId}-${w.id}`),
				exerciseId: String(ex.exerciseId ?? ''),
				weight: Math.max(0, Number(ex.weight) || 0),
				reps: Math.max(1, Math.round(Number(ex.reps) || 1)),
				sets: Math.max(1, Math.round(Number(ex.sets) || 1)),
			})),
			score: Number(w.score) || 0,
			level: w.level === 'good' || w.level === 'warning' || w.level === 'bad' ? w.level : 'good',
			totalVolumeKg: Math.max(0, Number(w.totalVolumeKg) || 0),
			totalSets: Math.max(0, Math.round(Number(w.totalSets) || 0)),
			createdAt: typeof w.createdAt === 'string' && w.createdAt ? w.createdAt : `${w.date}T00:00:00.000Z`,
		});
	}

	return [...byId.values()].sort((a, b) => {
		const dateCmp = b.date.localeCompare(a.date);
		return dateCmp !== 0 ? dateCmp : b.createdAt.localeCompare(a.createdAt);
	});
}
