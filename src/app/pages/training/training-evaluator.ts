import {
	calculateBmi,
	scaleExerciseDefault,
} from '../../core/services/athlete-profile.service';
import {
	AthleteProfile,
	EXERCISE_MAP,
	ExerciseAbility,
	ExerciseAssessment,
	ExerciseDefinition,
	LocalizedText,
	MUSCLE_GROUPS_ORDER,
	MUSCLE_GROUP_LABELS,
	MuscleFatigueInfo,
	MuscleGroup,
	QualityLevel,
	RecoverySnapshot,
	SUPPLEMENTS_MAP,
	SavedWorkout,
	SupplementDefinition,
	WorkoutAssessment,
	WorkoutExerciseEntry,
} from './training.model';

const STATUS_LABELS: Record<QualityLevel, LocalizedText> = {
	good: { ua: 'Хороший варіант', en: 'Good choice' },
	warning: { ua: 'Можна покращити', en: 'Needs tweaking' },
	bad: { ua: 'Поганий варіант', en: 'Poor choice' },
};

const SYNERGIST_MAP: Partial<Record<MuscleGroup, { group: MuscleGroup; factor: number }[]>> = {
	chest: [
		{ group: 'triceps', factor: 0.35 },
		{ group: 'delts', factor: 0.35 },
	],
	lats: [
		{ group: 'biceps', factor: 0.35 },
		{ group: 'brachioradialis', factor: 0.35 },
	],
	'mid-back': [
		{ group: 'biceps', factor: 0.3 },
		{ group: 'brachioradialis', factor: 0.35 },
		{ group: 'lower-back', factor: 0.25 },
	],
	'lower-back': [{ group: 'hamstrings', factor: 0.4 }],
	quads: [
		{ group: 'lower-back', factor: 0.35 },
		{ group: 'hamstrings', factor: 0.3 },
	],
	hamstrings: [{ group: 'lower-back', factor: 0.35 }],
	delts: [{ group: 'triceps', factor: 0.3 }],
};

export interface SupplementModifiers {
	activeSupplements: SupplementDefinition[];
	strengthBonusPct: number;
	repToleranceBonus: number;
	recoveryBoostPct: number;
	extraSetsTolerance: number;
	hasPreworkout: boolean;
}

export function getSupplementModifiers(profile: AthleteProfile): SupplementModifiers {
	const activeSupplements = (profile.supplements ?? [])
		.map((id) => SUPPLEMENTS_MAP[id])
		.filter((item): item is SupplementDefinition => Boolean(item));

	let strengthBonusPct = 0;
	let repToleranceBonus = 0;
	let recoveryBoostPct = 0;
	let extraSetsTolerance = 0;
	let hasPreworkout = false;

	for (const sup of activeSupplements) {
		strengthBonusPct += sup.strengthBonusPct;
		repToleranceBonus += sup.repToleranceBonus;
		recoveryBoostPct += sup.recoveryBoostPct;
		extraSetsTolerance += sup.extraSetsTolerance;
		if (sup.id === 'preworkout') {
			hasPreworkout = true;
		}
	}

	return {
		activeSupplements,
		strengthBonusPct: Math.min(0.1, strengthBonusPct),
		repToleranceBonus: Math.min(4, repToleranceBonus),
		recoveryBoostPct: Math.max(-0.1, Math.min(0.45, recoveryBoostPct)),
		extraSetsTolerance: Math.min(4, extraSetsTolerance),
		hasPreworkout,
	};
}

export function computeRecoverySnapshot(
	targetDate: string,
	savedWorkouts: SavedWorkout[],
	profile: AthleteProfile,
): RecoverySnapshot {
	const mods = getSupplementModifiers(profile);
	const bmi = calculateBmi(profile.bodyWeightKg, profile.heightCm);
	const baseMaxSets =
		profile.heightCm >= 188 || bmi >= 29 || bmi < 18.5 || profile.bodyWeightKg >= 105
			? 20
			: 24;

	const muscleFatigue = {} as Record<MuscleGroup, MuscleFatigueInfo>;
	for (const group of MUSCLE_GROUPS_ORDER) {
		if (group !== 'all') {
			muscleFatigue[group] = {
				muscleGroup: group,
				fatiguePct: 0,
				lastTrainedDaysAgo: 99,
			};
		}
	}

	const recoveryMultiplier = Math.max(0.55, 1 - mods.recoveryBoostPct);
	let systemicAccumulated = 0;
	let recentWorkoutsCount = 0;

	for (const workout of savedWorkouts) {
		const daysAgo = _diffDays(targetDate, workout.date);
		if (daysAgo < 0 || daysAgo > 4) {
			continue;
		}

		recentWorkoutsCount++;
		const decay = _timeDecay(daysAgo);
		const qualityFactor = workout.level === 'bad' ? 1.25 : workout.level === 'warning' ? 1.1 : 1;

		systemicAccumulated += workout.totalSets * 2.1 * decay * recoveryMultiplier * qualityFactor;

		for (const entry of workout.exercises) {
			const def = EXERCISE_MAP[entry.exerciseId];
			if (!def) continue;

			const sets = Math.max(0, Number(entry.sets) || 0);
			const directLoad = sets * 15 * decay * recoveryMultiplier * qualityFactor;

			const primary = muscleFatigue[def.muscleGroup];
			primary.fatiguePct = Math.min(100, Math.round(primary.fatiguePct + directLoad));
			primary.lastTrainedDaysAgo = Math.min(primary.lastTrainedDaysAgo, daysAgo);

			const synergists = SYNERGIST_MAP[def.muscleGroup] ?? [];
			for (const syn of synergists) {
				const target = muscleFatigue[syn.group];
				target.fatiguePct = Math.min(
					100,
					Math.round(target.fatiguePct + directLoad * syn.factor),
				);
				target.lastTrainedDaysAgo = Math.min(target.lastTrainedDaysAgo, daysAgo);
			}
		}
	}

	const systemicFatiguePct = Math.min(100, Math.round(systemicAccumulated));
	const readinessPct = Math.max(15, Math.round(100 - systemicFatiguePct * 0.8));
	const maxRecommendedSets = Math.max(
		10,
		baseMaxSets + mods.extraSetsTolerance - Math.round(systemicFatiguePct / 14),
	);

	const fatiguedMuscles = Object.values(muscleFatigue)
		.filter((info) => info.fatiguePct >= 25)
		.sort((a, b) => b.fatiguePct - a.fatiguePct);

	return {
		targetDate,
		readinessPct,
		recentWorkoutsCount,
		systemicFatiguePct,
		maxRecommendedSets,
		muscleFatigue,
		fatiguedMuscles,
		activeSupplements: mods.activeSupplements,
	};
}

export function estimateOneRepMax(weight: number, reps: number): number {
	if (weight <= 0 || reps <= 0) {
		return 0;
	}
	if (reps === 1) {
		return weight;
	}
	return weight * (1 + reps / 30);
}

export function evaluateExercise(
	entry: WorkoutExerciseEntry,
	profile: AthleteProfile,
	recovery?: RecoverySnapshot,
	recentWorkouts: SavedWorkout[] = [],
): ExerciseAssessment {
	const def = EXERCISE_MAP[entry.exerciseId];
	if (!def) {
		return {
			level: 'bad',
			score: 0,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: 'Невідома вправа у списку.',
				en: 'Unknown exercise in the list.',
			},
			suggestion: {
				ua: 'Видаліть цю вправу та оберіть зі списку.',
				en: 'Remove this exercise and pick one from the list.',
			},
		};
	}

	const weight = Number(entry.weight) || 0;
	const reps = Number(entry.reps) || 0;
	const sets = Number(entry.sets) || 0;

	if (sets <= 0 || reps <= 0 || weight < 0) {
		return {
			level: 'bad',
			score: 10,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: 'Кількість підходів і повторень має бути більшою за 0, а вага не може бути відʼємною.',
				en: 'Sets and reps must be greater than 0, and weight cannot be negative.',
			},
			suggestion: {
				ua: `Встановіть принаймні ${def.defaultSets} підх. × ${def.defaultReps} повт.`,
				en: `Set at least ${def.defaultSets} sets × ${def.defaultReps} reps.`,
			},
		};
	}

	const ability: ExerciseAbility =
		profile.abilities[def.id] ??
		scaleExerciseDefault(def, profile.bodyWeightKg, profile.heightCm);

	if (!def.allowsZeroWeight && weight === 0) {
		return {
			level: 'bad',
			score: 20,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `Для цієї вправи потрібна робоча вага (твоя норма — ${ability.weight} кг). 0 кг не дасть стимулу.`,
				en: `This exercise requires working weight (your baseline is ${ability.weight} kg). 0 kg gives no stimulus.`,
			},
			suggestion: {
				ua: `Вкажіть робочу вагу поблизу ${ability.weight} кг.`,
				en: `Set working weight close to ${ability.weight} kg.`,
			},
		};
	}

	const mods = getSupplementModifiers(profile);
	const bmi = calculateBmi(profile.bodyWeightKg, profile.heightCm);
	const bodyPortion = _bodyweightFactor(def) * profile.bodyWeightKg;
	const effectiveAbilityLoad =
		bodyPortion > 0 ? bodyPortion + ability.weight : Math.max(2.5, ability.weight);
	const effectivePlannedLoad = bodyPortion > 0 ? bodyPortion + weight : weight;

	// Supplements like creatine/preworkout boost effective 1RM tolerance
	const ability1RM =
		estimateOneRepMax(effectiveAbilityLoad, ability.reps) * (1 + mods.strengthBonusPct);
	const planned1RM = estimateOneRepMax(effectivePlannedLoad, reps);

	const maxExternal1RM = Math.max(0, Math.round((ability1RM - bodyPortion) * 10) / 10);
	const recommendedWeightForReps = _roundWeight(
		Math.max(0, ability1RM / (1 + reps / 30) - bodyPortion),
		def,
	);

	// 1. Recent workout fatigue on this specific muscle group
	const muscleState = recovery?.muscleFatigue[def.muscleGroup];
	if (muscleState && muscleState.fatiguePct >= 65) {
		const groupLabel = MUSCLE_GROUP_LABELS[def.muscleGroup];
		const daysLabelUa =
			muscleState.lastTrainedDaysAgo === 0
				? 'сьогодні на попередньому тренуванні'
				: `${muscleState.lastTrainedDaysAgo} дн. тому`;
		const daysLabelEn =
			muscleState.lastTrainedDaysAgo === 0
				? 'earlier today'
				: `${muscleState.lastTrainedDaysAgo} day(s) ago`;

		if (weight >= ability.weight * 0.92 || sets >= ability.sets) {
			const lighterWeight = _roundWeight(Math.max(0, weight * 0.82), def);
			return {
				level: 'bad',
				score: 32,
				statusLabel: STATUS_LABELS.bad,
				reason: {
					ua: `Мʼязи «${groupLabel.ua}» ще не відновились після тренування ${daysLabelUa} (втома ${muscleState.fatiguePct}%). Повна вага/обʼєм гальмуватимуть прогрес.`,
					en: `"${groupLabel.en}" is still fatigued from ${daysLabelEn} (${muscleState.fatiguePct}% fatigue). Heavy load now impairs recovery.`,
				},
				suggestion: {
					ua: `Знизь вагу до ~${lighterWeight} кг і скороти до ${Math.max(2, ability.sets - 1)} підх., або обери іншу групу мʼязів.`,
					en: `Drop weight to ~${lighterWeight} kg and ${Math.max(2, ability.sets - 1)} sets, or train another muscle group.`,
				},
			};
		}
	}

	// 2. Weight too heavy for current abilities (+ supplements)
	if (effectivePlannedLoad > ability1RM * 1.03) {
		return {
			level: 'bad',
			score: 22,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `Завелика вага (${weight} кг) для твоїх поточних здібностей: норма ${ability.weight} кг × ${ability.reps} повт. (макс. з урахуванням добавок ~${maxExternal1RM} кг).`,
				en: `Weight (${weight} kg) is too heavy for your ability (${ability.weight} kg × ${ability.reps} reps, est. max with supplements ~${maxExternal1RM} kg).`,
			},
			suggestion: {
				ua: `Зменш вагу до ${recommendedWeightForReps} кг для ${reps} повторень.`,
				en: `Lower weight to ${recommendedWeightForReps} kg for ${reps} reps.`,
			},
		};
	}

	if (planned1RM > ability1RM * 1.12) {
		const possibleReps = Math.max(
			1,
			Math.floor(30 * (ability1RM / Math.max(1, effectivePlannedLoad) - 1)),
		);
		return {
			level: 'bad',
			score: 30,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `Комбінація ${weight} кг × ${reps} повт. перевищує твій ресурс (${ability.weight} кг × ${ability.reps} повт.) більш ніж на 12% — ризик зриву техніки.`,
				en: `${weight} kg × ${reps} reps exceeds your capacity (${ability.weight} kg × ${ability.reps} reps) by over 12% — form breakdown risk.`,
			},
			suggestion: {
				ua: `Знизь вагу до ${recommendedWeightForReps} кг або скороти повтори до ${possibleReps}.`,
				en: `Reduce weight to ${recommendedWeightForReps} kg or lower reps to ${possibleReps}.`,
			},
		};
	}

	// 3. Weight too light relative to user's personal ability
	if (!def.allowsZeroWeight && ability.weight > 0 && weight < ability.weight * 0.55) {
		const minGoodWeight = _roundWeight(ability.weight * 0.75, def);
		if (reps <= ability.reps + 5) {
			return {
				level: 'bad',
				score: 38,
				statusLabel: STATUS_LABELS.bad,
				reason: {
					ua: `Замала вага (${weight} кг) відносно твоїх здібностей (${ability.weight} кг) — при ${reps} повтореннях навантаження заслабке.`,
					en: `Weight (${weight} kg) is too light for your level (${ability.weight} kg) — ${reps} reps will under-stimulate the muscle.`,
				},
				suggestion: {
					ua: `Підніми вагу хоча б до ${minGoodWeight}–${ability.weight} кг.`,
					en: `Increase weight to at least ${minGoodWeight}–${ability.weight} kg.`,
				},
			};
		}
		return {
			level: 'warning',
			score: 68,
			statusLabel: STATUS_LABELS.warning,
			reason: {
				ua: `Дуже легка вага (${weight} кг при нормі ${ability.weight} кг) — підходить лише для розминки або відновлення.`,
				en: `Very light weight (${weight} kg vs ${ability.weight} kg baseline) — mainly warm-up or recovery work.`,
			},
			suggestion: {
				ua: `Для основного стимулу підніми вагу до ${minGoodWeight} кг.`,
				en: `Raise weight to ${minGoodWeight} kg for main working sets.`,
			},
		};
	}

	// 4. Reps evaluation (against personal ability + height lever + supplements)
	const tallCompoundPenalty = profile.heightCm >= 186 && def.category === 'compound' ? 2 : 0;
	const categoryMaxReps =
		def.category === 'compound'
			? 14 - tallCompoundPenalty + mods.repToleranceBonus
			: def.category === 'isolation'
				? 22 + mods.repToleranceBonus
				: def.category === 'bodyweight'
					? 30 + mods.repToleranceBonus
					: 18 + mods.repToleranceBonus;
	const personalMaxReps = Math.max(ability.reps + 7 + mods.repToleranceBonus, categoryMaxReps);

	if (reps > personalMaxReps) {
		const targetWeight = _roundWeight(Math.max(weight + 2.5, ability.weight), def);
		return {
			level: 'bad',
			score: 36,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `Забагато повторень (${reps}): твоя робоча норма — ${ability.reps} повт.${tallCompoundPenalty ? ' (для зросту ' + profile.heightCm + ' см у базових вправах високі повтори швидше ламають техніку)' : ''}.`,
				en: `Too many reps (${reps}) vs your ${ability.reps}-rep baseline${tallCompoundPenalty ? ' (with ' + profile.heightCm + ' cm height, high-rep compounds fatigue form faster)' : ''}.`,
			},
			suggestion: {
				ua: `Збільш вагу (до ~${targetWeight} кг) і працюй у межах ${Math.max(6, ability.reps - 2)}–${ability.reps + 3} повторень.`,
				en: `Increase weight (to ~${targetWeight} kg) and stay around ${Math.max(6, ability.reps - 2)}–${ability.reps + 3} reps.`,
			},
		};
	}

	if (def.category === 'isolation' && reps < 6) {
		const saferWeight = _roundWeight(Math.max(2, ability.weight * 0.85), def);
		return {
			level: 'bad',
			score: 35,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `Замало повторень (${reps}) для ізоляційної вправи — зайве навантаження на суглоби та сухожилля.`,
				en: `Too few reps (${reps}) for an isolation exercise — excessive joint/tendon strain.`,
			},
			suggestion: {
				ua: `Зменш вагу до ${saferWeight} кг і роби 8–15 повторень.`,
				en: `Lower weight to ${saferWeight} kg and perform 8–15 reps.`,
			},
		};
	}

	const minExpectedReps =
		def.category === 'compound'
			? Math.max(2, Math.floor(ability.reps * 0.45))
			: Math.max(4, Math.floor(ability.reps * 0.55));

	if (reps < minExpectedReps && effectivePlannedLoad <= effectiveAbilityLoad * 1.06) {
		return {
			level: 'bad',
			score: 40,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `Замало повторень (${reps}) для ваги ${weight} кг відносно твоїх здібностей (${ability.weight} кг × ${ability.reps} повт.).`,
				en: `Too few reps (${reps}) at ${weight} kg compared to your ability (${ability.weight} kg × ${ability.reps} reps).`,
			},
			suggestion: {
				ua: `Додай повторень хоча б до ${Math.max(minExpectedReps, ability.reps - 1)} або збільш вагу.`,
				en: `Increase reps to at least ${Math.max(minExpectedReps, ability.reps - 1)} or raise weight.`,
			},
		};
	}

	// 5. Sets evaluation (body metrics + supplements + muscle fatigue)
	const recoveryPenalty =
		(profile.heightCm >= 186 || bmi >= 29 || profile.bodyWeightKg >= 105) &&
		def.category === 'compound'
			? 1
			: 0;
	const fatigueSetPenalty = muscleState && muscleState.fatiguePct >= 45 ? 1 : 0;
	const supplementSetBonus = Math.min(2, Math.floor(mods.extraSetsTolerance / 2));
	const maxGoodSets = Math.min(
		6,
		Math.max(2, ability.sets + 2 + supplementSetBonus - recoveryPenalty - fatigueSetPenalty),
	);

	if (sets > maxGoodSets + 1 || sets > 6) {
		return {
			level: 'bad',
			score: 34,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `Забагато підходів (${sets}): твоя норма — ${ability.sets} підх.${fatigueSetPenalty ? `, а мʼяз ще має залишкову втому (${muscleState?.fatiguePct}%)` : ''}.`,
				en: `Too many sets (${sets}) vs your ${ability.sets}-set baseline${fatigueSetPenalty ? ` with lingering muscle fatigue (${muscleState?.fatiguePct}%)` : ''}.`,
			},
			suggestion: {
				ua: `Скороти до ${ability.sets}–${maxGoodSets} робочих підходів.`,
				en: `Reduce to ${ability.sets}–${maxGoodSets} working sets.`,
			},
		};
	}

	if (sets > maxGoodSets) {
		return {
			level: 'warning',
			score: 72,
			statusLabel: STATUS_LABELS.warning,
			reason: {
				ua: `${sets} підх. вище твоєї звичної норми (${ability.sets} підх.). Слідкуй за технікою.`,
				en: `${sets} sets is above your ${ability.sets}-set baseline. Watch form.`,
			},
			suggestion: {
				ua: `Краще триматися ${ability.sets}–${maxGoodSets} підходів.`,
				en: `Prefer ${ability.sets}–${maxGoodSets} sets.`,
			},
		};
	}

	if (sets === 1 || (ability.sets >= 3 && sets < ability.sets - 1)) {
		return {
			level: 'warning',
			score: 68,
			statusLabel: STATUS_LABELS.warning,
			reason: {
				ua: `Замало підходів (${sets}) відносно твоєї норми (${ability.sets} підх.).`,
				en: `Too few sets (${sets}) relative to your ${ability.sets}-set baseline.`,
			},
			suggestion: {
				ua: `Зроби хоча б ${Math.max(2, ability.sets - 1)}–${ability.sets} робочих підходів.`,
				en: `Aim for at least ${Math.max(2, ability.sets - 1)}–${ability.sets} working sets.`,
			},
		};
	}

	// Moderate recent fatigue warning (45-64% fatigue)
	if (muscleState && muscleState.fatiguePct >= 45) {
		const groupLabel = MUSCLE_GROUP_LABELS[def.muscleGroup];
		return {
			level: 'warning',
			score: 78,
			statusLabel: STATUS_LABELS.warning,
			reason: {
				ua: `Група «${groupLabel.ua}» має залишкову втому (${muscleState.fatiguePct}%) після недавнього тренування.`,
				en: `"${groupLabel.en}" has moderate lingering fatigue (${muscleState.fatiguePct}%) from a recent session.`,
			},
			suggestion: {
				ua: `Тримай ${sets} підходи у запасі 1–2 повторів до відмови.`,
				en: `Keep ${sets} sets with 1–2 reps in reserve.`,
			},
		};
	}

	// Check progression vs most recent session of same exercise (if recovered)
	if (recovery && recentWorkouts.length > 0) {
		const lastMatch = _findPreviousExercise(def.id, recovery.targetDate, recentWorkouts);
		if (lastMatch && (!muscleState || muscleState.fatiguePct < 30)) {
			const prevVol = lastMatch.entry.weight * lastMatch.entry.reps * lastMatch.entry.sets;
			const curVol = weight * reps * sets;
			if (curVol > 0 && curVol === prevVol && lastMatch.daysAgo >= 3) {
				const stepWeight = _roundWeight(weight + (def.defaultWeight <= 20 ? 1 : 2.5), def);
				return {
					level: 'good',
					score: 93,
					statusLabel: STATUS_LABELS.good,
					reason: {
						ua: `Добре підходить під твої здібності. Минулого разу (${lastMatch.daysAgo} дн. тому) ти вже виконав такий самий обʼєм.`,
						en: `Fits your abilities well. You matched this exact volume ${lastMatch.daysAgo} day(s) ago.`,
					},
					suggestion: {
						ua: `За бажання можеш спробувати прогресію: ${stepWeight} кг або +1 повторення.`,
						en: `Optional progression: try ${stepWeight} kg or +1 rep.`,
					},
				};
			}
		}
	}

	return {
		level: 'good',
		score: 96,
		statusLabel: STATUS_LABELS.good,
		reason: {
			ua: `Оптимально під твої здібності (${ability.weight > 0 ? ability.weight + ' кг × ' : ''}${ability.reps}×${ability.sets})${mods.activeSupplements.length > 0 ? ' та прийом добавок' : ''}.`,
			en: `Optimal for your abilities (${ability.weight > 0 ? ability.weight + ' kg × ' : ''}${ability.reps}×${ability.sets})${mods.activeSupplements.length > 0 ? ' and active supplements' : ''}.`,
		},
	};
}

export function evaluateWorkout(
	entries: WorkoutExerciseEntry[],
	profile: AthleteProfile,
	targetDate = _todayStr(),
	recentWorkouts: SavedWorkout[] = [],
): WorkoutAssessment {
	const recovery = computeRecoverySnapshot(targetDate, recentWorkouts, profile);
	const mods = getSupplementModifiers(profile);

	if (entries.length === 0) {
		return {
			level: 'warning',
			score: 0,
			totalSets: 0,
			totalReps: 0,
			totalVolumeKg: 0,
			estimatedMinutes: 0,
			badCount: 0,
			warningCount: 0,
			summaryTitle: {
				ua: 'Оберіть вправи для тренування',
				en: 'Select exercises for your workout',
			},
			summaryDescription: {
				ua: `Готовність на обрану дату: ${recovery.readinessPct}%. Рекомендовано до ${recovery.maxRecommendedSets} підх.`,
				en: `Readiness for selected date: ${recovery.readinessPct}%. Recommended up to ${recovery.maxRecommendedSets} sets.`,
			},
			recommendations: [
				{
					ua:
						recovery.fatiguedMuscles.length > 0
							? `Врахуй недавню втому (${recovery.fatiguedMuscles.map((m) => MUSCLE_GROUP_LABELS[m.muscleGroup].ua).slice(0, 3).join(', ')}) — краще обрати свіжі групи мʼязів.`
							: 'Додайте 3–6 вправ для обраних груп мʼязів (1–2 базові + допоміжні/ізоляція).',
					en:
						recovery.fatiguedMuscles.length > 0
							? `Recent fatigue on ${recovery.fatiguedMuscles.map((m) => MUSCLE_GROUP_LABELS[m.muscleGroup].en).slice(0, 3).join(', ')} — consider training fresher muscles.`
							: 'Add 3–6 exercises for your target muscles (1–2 compounds + accessories/isolation).',
				},
			],
		};
	}

	const assessments = entries.map((entry) => ({
		entry,
		def: EXERCISE_MAP[entry.exerciseId],
		result: evaluateExercise(entry, profile, recovery, recentWorkouts),
	}));

	const totalSets = entries.reduce((sum, item) => sum + Math.max(0, Number(item.sets) || 0), 0);
	const totalReps = entries.reduce(
		(sum, item) => sum + Math.max(0, Number(item.sets) || 0) * Math.max(0, Number(item.reps) || 0),
		0,
	);
	const totalVolumeKg = Math.round(
		entries.reduce((sum, item) => {
			const def = EXERCISE_MAP[item.exerciseId];
			const effectiveWeight =
				(def ? _bodyweightFactor(def) * profile.bodyWeightKg : 0) +
				Math.max(0, Number(item.weight) || 0);
			return (
				sum +
				effectiveWeight *
					Math.max(0, Number(item.reps) || 0) *
					Math.max(0, Number(item.sets) || 0)
			);
		}, 0),
	);
	const estimatedMinutes = Math.max(10, Math.round(totalSets * 3 + entries.length * 2));

	const badItems = assessments.filter((a) => a.result.level === 'bad');
	const warningItems = assessments.filter((a) => a.result.level === 'warning');

	const avgExerciseScore =
		assessments.reduce((sum, a) => sum + a.result.score, 0) / assessments.length;

	let score = avgExerciseScore;
	const recommendations: LocalizedText[] = [];

	for (const item of [...badItems, ...warningItems]) {
		if (item.result.suggestion && item.def) {
			recommendations.push({
				ua: `${item.def.name.ua}: ${item.result.suggestion.ua}`,
				en: `${item.def.name.en}: ${item.result.suggestion.en}`,
			});
		}
	}

	// Duplicate exercise check
	const counts = new Map<string, number>();
	for (const entry of entries) {
		counts.set(entry.exerciseId, (counts.get(entry.exerciseId) ?? 0) + 1);
	}
	const duplicates = [...counts.entries()].filter(([, count]) => count > 1);
	if (duplicates.length > 0) {
		score -= 10;
		const dupNamesUa = duplicates
			.map(([id]) => EXERCISE_MAP[id]?.name.ua ?? id)
			.join(', ');
		const dupNamesEn = duplicates
			.map(([id]) => EXERCISE_MAP[id]?.name.en ?? id)
			.join(', ');
		recommendations.push({
			ua: `Є дублювання вправ (${dupNamesUa}) — краще обʼєднати підходи або замінити на іншу вправу.`,
			en: `Duplicate exercises (${dupNamesEn}) — merge sets or swap one for a variation.`,
		});
	}

	// Personalized total volume thresholds factoring in recent workouts + supplements + body metrics
	const maxOptimalSets = recovery.maxRecommendedSets;
	if (totalSets < 6) {
		score -= 18;
		recommendations.push({
			ua: `Загальний обʼєм замалий (${totalSets} підх.). Для повноцінного тренування краще набрати 10–${Math.min(18, maxOptimalSets)} робочих підходів.`,
			en: `Total volume is low (${totalSets} sets). Aim for 10–${Math.min(18, maxOptimalSets)} working sets.`,
		});
	} else if (totalSets > maxOptimalSets) {
		score -= 22;
		recommendations.push({
			ua: `Обʼєм (${totalSets} підх.) перевищує твій безпечний ліміт (${maxOptimalSets} підх.) з урахуванням недавніх тренувань (готовність ${recovery.readinessPct}%), параметрів тіла та добавок. Скороти до ${Math.max(10, maxOptimalSets - 4)}–${maxOptimalSets} підходів.`,
			en: `Volume (${totalSets} sets) exceeds your limit (${maxOptimalSets} sets) given recent workouts (${recovery.readinessPct}% readiness), body stats, and supplements. Trim to ${Math.max(10, maxOptimalSets - 4)}–${maxOptimalSets} sets.`,
		});
	}

	if (mods.hasPreworkout && totalSets > 18) {
		score -= 6;
		recommendations.push({
			ua: 'Передтренувальний комплекс маскує втому, але понад 18 підходів під кофеїном сильно виснажать ЦНС наступного дня.',
			en: 'Pre-workout masks fatigue, but >18 sets under stimulants will heavily tax CNS recovery tomorrow.',
		});
	}

	if (recovery.systemicFatiguePct >= 55 && totalSets >= 14) {
		score -= 8;
		recommendations.push({
			ua: `Після недавніх тренувань загальна готовність знижена (${recovery.readinessPct}%) — краще провести легше розвантажувальне тренування до 10–12 підходів.`,
			en: `Recent workouts lowered readiness to ${recovery.readinessPct}% — consider a lighter 10–12 set session.`,
		});
	}

	if (entries.length < 3) {
		score -= 10;
		recommendations.push({
			ua: 'У тренуванні менше 3 вправ — додайте ще 1–3 вправи для кращого балансу.',
			en: 'Fewer than 3 exercises selected — add 1–3 more exercises for better balance.',
		});
	} else if (entries.length > 8) {
		score -= 12;
		recommendations.push({
			ua: 'Понад 8 вправ розпорошують сили — краще залишити 4–7 ключових вправ.',
			en: 'More than 8 exercises dilutes focus — keep 4–7 key movements per session.',
		});
	}

	// Compound base check
	const hasBase = assessments.some(
		(a) => a.def?.category === 'compound' || a.def?.category === 'bodyweight',
	);
	if (entries.length >= 3 && !hasBase) {
		score -= 10;
		recommendations.push({
			ua: 'Усі обрані вправи ізоляційні — додайте хоча б 1 базову (жим, присідання, тягу або підтягування).',
			en: 'All selected exercises are isolations — add at least 1 compound lift.',
		});
	}

	// Heavy lower-back fatigue check
	const squatSets = entries
		.filter((e) => e.exerciseId === 'squat')
		.reduce((s, e) => s + (Number(e.sets) || 0), 0);
	const lowerBackSets = entries
		.filter((e) => e.exerciseId === 'deadlift' || e.exerciseId === 'romanian-deadlift')
		.reduce((s, e) => s + (Number(e.sets) || 0), 0);
	if (squatSets >= 4 && lowerBackSets >= 4) {
		score -= 10;
		recommendations.push({
			ua: 'Присідання й важкі тяги разом в один день перевантажують поперек — рознесіть їх на різні дні або зменшіть підходи.',
			en: 'Heavy squats and deadlifts on the same day overload the lower back — split them or reduce sets.',
		});
	}

	if (badItems.length > 0) {
		score -= badItems.length * 8;
	}

	const clampedScore = Math.max(0, Math.min(100, Math.round(score)));
	const level: QualityLevel =
		badItems.length > 0 || clampedScore < 55
			? 'bad'
			: warningItems.length > 0 || clampedScore < 80
				? 'warning'
				: 'good';

	if (recommendations.length === 0) {
		recommendations.push({
			ua: `План чудово пасує під твою готовність (${recovery.readinessPct}%), параметри (${profile.bodyWeightKg} кг, ${profile.heightCm} см)${mods.activeSupplements.length > 0 ? ' та обрані добавки' : ''}. Для прогресу додай +1–2.5 кг наступного разу.`,
			en: `Great fit for your readiness (${recovery.readinessPct}%), stats (${profile.bodyWeightKg} kg, ${profile.heightCm} cm)${mods.activeSupplements.length > 0 ? ', and supplements' : ''}. Aim for +1–2.5 kg next time.`,
		});
	}

	return {
		level,
		score: clampedScore,
		totalSets,
		totalReps,
		totalVolumeKg,
		estimatedMinutes,
		badCount: badItems.length,
		warningCount: warningItems.length,
		summaryTitle: _summaryTitle(clampedScore, level),
		summaryDescription: _summaryDescription(level, badItems.length, totalSets, recovery),
		recommendations,
	};
}

function _findPreviousExercise(
	exerciseId: string,
	targetDate: string,
	savedWorkouts: SavedWorkout[],
): { entry: WorkoutExerciseEntry; daysAgo: number } | null {
	const sorted = [...savedWorkouts]
		.filter((w) => _diffDays(targetDate, w.date) >= 1)
		.sort((a, b) => b.date.localeCompare(a.date));

	for (const workout of sorted) {
		const match = workout.exercises.find((e) => e.exerciseId === exerciseId);
		if (match) {
			return {
				entry: match,
				daysAgo: _diffDays(targetDate, workout.date),
			};
		}
	}
	return null;
}

function _diffDays(laterDateStr: string, earlierDateStr: string): number {
	const [y1, m1, d1] = laterDateStr.split('-').map(Number);
	const [y2, m2, d2] = earlierDateStr.split('-').map(Number);
	if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) {
		return 99;
	}
	const t1 = Date.UTC(y1, m1 - 1, d1);
	const t2 = Date.UTC(y2, m2 - 1, d2);
	return Math.round((t1 - t2) / (1000 * 60 * 60 * 24));
}

function _timeDecay(daysAgo: number): number {
	switch (daysAgo) {
		case 0:
			return 1;
		case 1:
			return 0.85;
		case 2:
			return 0.55;
		case 3:
			return 0.3;
		default:
			return 0.12;
	}
}

function _todayStr(): string {
	const now = new Date();
	const y = now.getFullYear();
	const m = String(now.getMonth() + 1).padStart(2, '0');
	const d = String(now.getDate()).padStart(2, '0');
	return `${y}-${m}-${d}`;
}

function _bodyweightFactor(def: ExerciseDefinition): number {
	if (def.id === 'pull-ups' || def.id === 'dips') {
		return 1;
	}
	if (def.id === 'back-extension' || def.id === 'hanging-leg-raise' || def.id === 'crunches') {
		return 0.45;
	}
	return 0;
}

function _roundWeight(value: number, def: ExerciseDefinition): number {
	const step = def.defaultWeight <= 20 ? 1 : 2.5;
	if (value <= 0) {
		return def.allowsZeroWeight ? 0 : step;
	}
	return Math.max(step, Math.round(value / step) * step);
}

function _summaryTitle(score: number, level: QualityLevel): LocalizedText {
	if (level === 'good' && score >= 90) {
		return { ua: 'Відмінне тренування', en: 'Excellent Workout' };
	}
	if (level === 'good') {
		return { ua: 'Хороше тренування', en: 'Good Workout' };
	}
	if (level === 'warning') {
		return { ua: 'Середня якість — варто підкоригувати', en: 'Moderate — Needs Adjustments' };
	}
	return { ua: 'Поганий варіант тренування', en: 'Poor Workout Setup' };
}

function _summaryDescription(
	level: QualityLevel,
	badCount: number,
	totalSets: number,
	recovery: RecoverySnapshot,
): LocalizedText {
	if (level === 'good') {
		return {
			ua: `Навантаження (${totalSets} підх.) оптимальне для твоїх здібностей та готовності ${recovery.readinessPct}%.`,
			en: `Workload (${totalSets} sets) matches your abilities and ${recovery.readinessPct}% readiness well.`,
		};
	}
	if (level === 'warning') {
		return {
			ua: `Готовність на дату ${recovery.readinessPct}% — кілька параметрів краще підкоригувати.`,
			en: `${recovery.readinessPct}% readiness on this date — a few parameters could be tweaked.`,
		};
	}
	return {
		ua:
			badCount > 0
				? `Виявлено ${badCount} невідповідних вправ за твоїми здібностями або недавньою втомою.`
				: 'Поточний обʼєм або баланс вправ не підходить під твою готовність.',
		en:
			badCount > 0
				? `Detected ${badCount} exercise mismatches against your abilities or recent fatigue.`
				: 'Current volume or balance is suboptimal for your readiness.',
	};
}
