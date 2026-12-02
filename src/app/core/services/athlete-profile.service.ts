import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID, Service, signal } from '@angular/core';
import {
	AthleteProfile,
	EXERCISE_CATALOG,
	EXERCISE_MAP,
	ExerciseAbility,
	ExerciseDefinition,
	SUPPLEMENTS_MAP,
	SupplementId,
} from '../../pages/training/training.model';

const STORAGE_KEY = 'mysport_athlete_profile_v1';
const DEFAULT_BODY_WEIGHT_KG = 75;
const DEFAULT_HEIGHT_CM = 175;

@Service()
export class AthleteProfileService {
	private readonly _platformId = inject(PLATFORM_ID);

	readonly profile = signal<AthleteProfile>(this._loadInitialProfile());

	updateBodyMetrics(bodyWeightKg: number, heightCm: number): void {
		const safeWeight = _clampNumber(bodyWeightKg, 35, 250, DEFAULT_BODY_WEIGHT_KG);
		const safeHeight = _clampNumber(heightCm, 120, 240, DEFAULT_HEIGHT_CM);

		this.profile.update((current) => {
			const updated: AthleteProfile = {
				...current,
				bodyWeightKg: safeWeight,
				heightCm: safeHeight,
			};
			this._persist(updated);
			return updated;
		});
	}

	toggleSupplement(supplementId: SupplementId): void {
		this.profile.update((current) => {
			const exists = current.supplements.includes(supplementId);
			const nextSupplements = exists
				? current.supplements.filter((id) => id !== supplementId)
				: [...current.supplements, supplementId];

			const updated: AthleteProfile = {
				...current,
				supplements: nextSupplements,
			};
			this._persist(updated);
			return updated;
		});
	}

	updateAbility(exerciseId: string, patch: Partial<ExerciseAbility>): void {
		this.profile.update((current) => {
			const existing =
				current.abilities[exerciseId] ??
				this._defaultAbilityFor(
					EXERCISE_MAP[exerciseId],
					current.bodyWeightKg,
					current.heightCm,
				);
			const nextAbility: ExerciseAbility = {
				weight:
					patch.weight !== undefined
						? Math.max(0, Number(patch.weight) || 0)
						: existing.weight,
				reps:
					patch.reps !== undefined
						? Math.max(1, Math.round(Number(patch.reps) || 1))
						: existing.reps,
				sets:
					patch.sets !== undefined
						? Math.max(1, Math.round(Number(patch.sets) || 1))
						: existing.sets,
			};

			const updated: AthleteProfile = {
				...current,
				abilities: {
					...current.abilities,
					[exerciseId]: nextAbility,
				},
			};
			this._persist(updated);
			return updated;
		});
	}

	getAbility(exerciseId: string): ExerciseAbility {
		const current = this.profile();
		return (
			current.abilities[exerciseId] ??
			this._defaultAbilityFor(
				EXERCISE_MAP[exerciseId],
				current.bodyWeightKg,
				current.heightCm,
			)
		);
	}

	recalculateAbilitiesFromBody(): void {
		this.profile.update((current) => {
			const updated: AthleteProfile = {
				...current,
				abilities: buildScaledAbilities(current.bodyWeightKg, current.heightCm),
			};
			this._persist(updated);
			return updated;
		});
	}

	resetDefaults(): void {
		const fresh: AthleteProfile = {
			bodyWeightKg: DEFAULT_BODY_WEIGHT_KG,
			heightCm: DEFAULT_HEIGHT_CM,
			supplements: [],
			abilities: buildScaledAbilities(DEFAULT_BODY_WEIGHT_KG, DEFAULT_HEIGHT_CM),
		};
		this.profile.set(fresh);
		this._persist(fresh);
	}

	private _loadInitialProfile(): AthleteProfile {
		const defaults: AthleteProfile = {
			bodyWeightKg: DEFAULT_BODY_WEIGHT_KG,
			heightCm: DEFAULT_HEIGHT_CM,
			supplements: [],
			abilities: buildScaledAbilities(DEFAULT_BODY_WEIGHT_KG, DEFAULT_HEIGHT_CM),
		};

		if (!isPlatformBrowser(this._platformId)) {
			return defaults;
		}

		try {
			const raw = window.localStorage.getItem(STORAGE_KEY);
			if (!raw) {
				return defaults;
			}
			const parsed = JSON.parse(raw) as Partial<AthleteProfile>;
			const bodyWeightKg = _clampNumber(
				Number(parsed.bodyWeightKg),
				35,
				250,
				DEFAULT_BODY_WEIGHT_KG,
			);
			const heightCm = _clampNumber(
				Number(parsed.heightCm),
				120,
				240,
				DEFAULT_HEIGHT_CM,
			);
			const baseAbilities = buildScaledAbilities(bodyWeightKg, heightCm);

			const mergedAbilities: Record<string, ExerciseAbility> = { ...baseAbilities };
			if (parsed.abilities && typeof parsed.abilities === 'object') {
				for (const def of EXERCISE_CATALOG) {
					const stored = parsed.abilities[def.id];
					if (stored && typeof stored === 'object') {
						mergedAbilities[def.id] = {
							weight: Math.max(0, Number(stored.weight) || 0),
							reps: Math.max(1, Math.round(Number(stored.reps) || def.defaultReps)),
							sets: Math.max(1, Math.round(Number(stored.sets) || def.defaultSets)),
						};
					}
				}
			}

			const supplements = Array.isArray(parsed.supplements)
				? parsed.supplements.filter(
						(id): id is SupplementId =>
							typeof id === 'string' && id in SUPPLEMENTS_MAP,
					)
				: [];

			return {
				bodyWeightKg,
				heightCm,
				supplements,
				abilities: mergedAbilities,
			};
		} catch {
			return defaults;
		}
	}

	private _defaultAbilityFor(
		def: ExerciseDefinition | undefined,
		bodyWeightKg: number,
		heightCm: number,
	): ExerciseAbility {
		if (!def) {
			return { weight: 20, reps: 10, sets: 3 };
		}
		return scaleExerciseDefault(def, bodyWeightKg, heightCm);
	}

	private _persist(profile: AthleteProfile): void {
		if (!isPlatformBrowser(this._platformId)) {
			return;
		}
		try {
			window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
		} catch (error) {
			console.error(error);
		}
	}
}

export function buildScaledAbilities(
	bodyWeightKg: number,
	heightCm: number,
): Record<string, ExerciseAbility> {
	return Object.fromEntries(
		EXERCISE_CATALOG.map((def) => [
			def.id,
			scaleExerciseDefault(def, bodyWeightKg, heightCm),
		]),
	);
}

export function scaleExerciseDefault(
	def: ExerciseDefinition,
	bodyWeightKg: number,
	heightCm: number,
): ExerciseAbility {
	const weightScale = Math.pow(Math.max(40, bodyWeightKg) / DEFAULT_BODY_WEIGHT_KG, 0.72);
	const heightLever = heightCm >= 188 ? 0.94 : heightCm <= 165 ? 1.04 : 1;

	const rawWeight =
		def.defaultWeight === 0
			? 0
			: def.defaultWeight * weightScale * (def.category === 'compound' ? heightLever : 1);

	const step = def.defaultWeight <= 20 ? 1 : 2.5;
	const roundedWeight =
		def.defaultWeight === 0 ? 0 : Math.max(step, Math.round(rawWeight / step) * step);

	return {
		weight: roundedWeight,
		reps: def.defaultReps,
		sets: def.defaultSets,
	};
}

export function calculateBmi(bodyWeightKg: number, heightCm: number): number {
	const heightM = Math.max(1.2, heightCm / 100);
	return Number((bodyWeightKg / (heightM * heightM)).toFixed(1));
}

function _clampNumber(value: number, min: number, max: number, fallback: number): number {
	if (!Number.isFinite(value)) {
		return fallback;
	}
	return Math.max(min, Math.min(max, value));
}
