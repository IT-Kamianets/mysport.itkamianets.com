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
	QualityLevel,
	WorkoutAssessment,
	WorkoutExerciseEntry,
} from './training.model';

const STATUS_LABELS: Record<QualityLevel, LocalizedText> = {
	good: { ua: 'Хороший варіант', en: 'Good choice' },
	warning: { ua: 'Можна покращити', en: 'Needs tweaking' },
	bad: { ua: 'Поганий варіант', en: 'Poor choice' },
};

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

	const bmi = calculateBmi(profile.bodyWeightKg, profile.heightCm);
	const bodyPortion = _bodyweightFactor(def) * profile.bodyWeightKg;
	const effectiveAbilityLoad =
		bodyPortion > 0 ? bodyPortion + ability.weight : Math.max(2.5, ability.weight);
	const effectivePlannedLoad = bodyPortion > 0 ? bodyPortion + weight : weight;

	const ability1RM = estimateOneRepMax(effectiveAbilityLoad, ability.reps);
	const planned1RM = estimateOneRepMax(effectivePlannedLoad, reps);

	// 1. Weight too heavy for current abilities (exceeds estimated max or high rep overload)
	const maxExternal1RM = Math.max(0, Math.round((ability1RM - bodyPortion) * 10) / 10);
	const recommendedWeightForReps = _roundWeight(
		Math.max(0, ability1RM / (1 + reps / 30) - bodyPortion),
		def,
	);

	if (effectivePlannedLoad > ability1RM * 1.03) {
		return {
			level: 'bad',
			score: 22,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `Завелика вага (${weight} кг) для твоїх поточних здібностей: твоя норма ${ability.weight} кг × ${ability.reps} повт. (розрахунковий максимум ~${maxExternal1RM} кг).`,
				en: `Weight (${weight} kg) is too heavy for your current ability (${ability.weight} kg × ${ability.reps} reps, estimated max ~${maxExternal1RM} kg).`,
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
				ua: `Комбінація ${weight} кг × ${reps} повт. перевищує твої здібності (${ability.weight} кг × ${ability.reps} повт.) більш ніж на 12% — високий ризик зриву техніки.`,
				en: `${weight} kg × ${reps} reps exceeds your current ability (${ability.weight} kg × ${ability.reps} reps) by over 12% — high risk of form breakdown.`,
			},
			suggestion: {
				ua: `Знизь вагу до ${recommendedWeightForReps} кг або скороти повтори до ${possibleReps}.`,
				en: `Reduce weight to ${recommendedWeightForReps} kg or lower reps to ${possibleReps}.`,
			},
		};
	}

	// 2. Weight too light relative to user's personal ability
	if (!def.allowsZeroWeight && ability.weight > 0 && weight < ability.weight * 0.55) {
		const minGoodWeight = _roundWeight(ability.weight * 0.75, def);
		if (reps <= ability.reps + 5) {
			return {
				level: 'bad',
				score: 38,
				statusLabel: STATUS_LABELS.bad,
				reason: {
					ua: `Замала вага (${weight} кг) відносно твоїх здібностей (${ability.weight} кг) — при ${reps} повтореннях мʼязи майже не отримають стимулу.`,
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
				ua: `Дуже легка вага (${weight} кг при твоїй нормі ${ability.weight} кг) — підходить лише для розминки або пампінгу.`,
				en: `Very light weight (${weight} kg vs your ${ability.weight} kg baseline) — mainly warm-up or pump work.`,
			},
			suggestion: {
				ua: `Для основного навантаження підніми вагу до ${minGoodWeight} кг.`,
				en: `Raise weight to ${minGoodWeight} kg for main working sets.`,
			},
		};
	}

	// 3. Reps evaluation (against personal ability + height lever + category)
	const tallCompoundPenalty = profile.heightCm >= 186 && def.category === 'compound' ? 2 : 0;
	const categoryMaxReps =
		def.category === 'compound'
			? 14 - tallCompoundPenalty
			: def.category === 'isolation'
				? 22
				: def.category === 'bodyweight'
					? 30
					: 18;
	const personalMaxReps = Math.max(ability.reps + 7, categoryMaxReps);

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
				ua: `Замало повторень (${reps}) для ізоляційної вправи — силове навантаження на суглоби та сухожилля тут зайве.`,
				en: `Too few reps (${reps}) for an isolation exercise — heavy joint/tendon strain with little benefit.`,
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
				ua: `Замало повторень (${reps}) для ваги ${weight} кг: за твоїми здібностями (${ability.weight} кг × ${ability.reps} повт.) це недопрацювання.`,
				en: `Too few reps (${reps}) at ${weight} kg compared to your ability (${ability.weight} kg × ${ability.reps} reps).`,
			},
			suggestion: {
				ua: `Додай повторень хоча б до ${Math.max(minExpectedReps, ability.reps - 1)} або збільш вагу.`,
				en: `Increase reps to at least ${Math.max(minExpectedReps, ability.reps - 1)} or raise weight.`,
			},
		};
	}

	// 4. Sets evaluation (against personal ability + body weight / height recovery)
	const recoveryPenalty =
		(profile.heightCm >= 186 || bmi >= 29 || profile.bodyWeightKg >= 105) &&
		def.category === 'compound'
			? 1
			: 0;
	const maxGoodSets = Math.min(6, Math.max(3, ability.sets + 2 - recoveryPenalty));

	if (sets > maxGoodSets + 1 || sets > 6) {
		return {
			level: 'bad',
			score: 34,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `Забагато підходів (${sets}): твоя робоча норма — ${ability.sets} підх. З урахуванням параметрів (${profile.bodyWeightKg} кг, ${profile.heightCm} см) це створить зайву перевтому.`,
				en: `Too many sets (${sets}) vs your ${ability.sets}-set baseline. Given your stats (${profile.bodyWeightKg} kg, ${profile.heightCm} cm), this risks overreaching.`,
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
				ua: `${sets} підх. трохи більше за твою звичну норму (${ability.sets} підх.). Слідкуй за технікою в останніх підходах.`,
				en: `${sets} sets is slightly above your ${ability.sets}-set baseline. Watch form on final sets.`,
			},
			suggestion: {
				ua: `Краще триматися ${ability.sets}–${maxGoodSets} підходів або додавати не більше +1 підходу за тиждень.`,
				en: `Prefer ${ability.sets}–${maxGoodSets} sets or progress by at most +1 set.`,
			},
		};
	}

	if (sets === 1 || (ability.sets >= 3 && sets < ability.sets - 1)) {
		return {
			level: 'warning',
			score: 68,
			statusLabel: STATUS_LABELS.warning,
			reason: {
				ua: `Замало підходів (${sets}) відносно твоєї норми (${ability.sets} підх.) — стимулу може бути недостатньо.`,
				en: `Too few sets (${sets}) relative to your ${ability.sets}-set baseline.`,
			},
			suggestion: {
				ua: `Зроби хоча б ${Math.max(2, ability.sets - 1)}–${ability.sets} робочих підходів.`,
				en: `Aim for at least ${Math.max(2, ability.sets - 1)}–${ability.sets} working sets.`,
			},
		};
	}

	if (weight > ability.weight * 1.12 && reps >= ability.reps) {
		const gentleStep = _roundWeight(ability.weight * 1.05, def);
		return {
			level: 'warning',
			score: 76,
			statusLabel: STATUS_LABELS.warning,
			reason: {
				ua: `Агресивний стрибок ваги (${weight} кг замість ${ability.weight} кг) при тій же кількості повторень.`,
				en: `Aggressive weight jump (${weight} kg vs ${ability.weight} kg) at the same reps.`,
			},
			suggestion: {
				ua: `Для плавної прогресії краще почати з ${gentleStep} кг або зменшити повтори на 1–2.`,
				en: `For smoother progression, try ${gentleStep} kg or drop 1–2 reps.`,
			},
		};
	}

	return {
		level: 'good',
		score: 96,
		statusLabel: STATUS_LABELS.good,
		reason: {
			ua: `Чудово відповідає твоїм здібностям (${ability.weight > 0 ? ability.weight + ' кг × ' : ''}${ability.reps}×${ability.sets}).`,
			en: `Fits your current abilities well (${ability.weight > 0 ? ability.weight + ' kg × ' : ''}${ability.reps}×${ability.sets}).`,
		},
	};
}

export function evaluateWorkout(
	entries: WorkoutExerciseEntry[],
	profile: AthleteProfile,
): WorkoutAssessment {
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
				ua: 'Додайте вправи зі списку — оцінка враховуватиме твої здібності, вагу та зріст з налаштувань.',
				en: 'Add exercises from the list — scoring uses your abilities, body weight, and height from Settings.',
			},
			recommendations: [
				{
					ua: 'Додайте 3–6 вправ для обраних груп мʼязів (1–2 базові + допоміжні/ізоляція).',
					en: 'Add 3–6 exercises for your target muscles (1–2 compounds + accessories/isolation).',
				},
			],
		};
	}

	const assessments = entries.map((entry) => ({
		entry,
		def: EXERCISE_MAP[entry.exerciseId],
		result: evaluateExercise(entry, profile),
	}));

	const totalSets = entries.reduce((sum, item) => sum + Math.max(0, Number(item.sets) || 0), 0);
	const totalReps = entries.reduce(
		(sum, item) => sum + Math.max(0, Number(item.sets) || 0) * Math.max(0, Number(item.reps) || 0),
		0,
	);
	const totalVolumeKg = entries.reduce(
		(sum, item) =>
			sum +
			Math.max(0, Number(item.weight) || 0) *
				Math.max(0, Number(item.reps) || 0) *
				Math.max(0, Number(item.sets) || 0),
		0,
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
			ua: `Є дублювання вправ (${dupNamesUa}) — краще обʼєднати підходи або замінити на іншу вправу для тієї ж групи мʼязів.`,
			en: `Duplicate exercises (${dupNamesEn}) — merge sets or swap one for another exercise in that muscle group.`,
		});
	}

	// Personalized total volume thresholds from body weight & height
	const bmi = calculateBmi(profile.bodyWeightKg, profile.heightCm);
	const maxOptimalSets =
		profile.heightCm >= 188 || bmi >= 29 || bmi < 18.5 || profile.bodyWeightKg >= 105
			? 20
			: 24;

	if (totalSets < 6) {
		score -= 18;
		recommendations.push({
			ua: `Загальний обʼєм замалий (${totalSets} підх.). Для повноцінного тренування краще набрати 10–18 робочих підходів.`,
			en: `Total volume is low (${totalSets} sets). Aim for 10–18 working sets for a complete session.`,
		});
	} else if (totalSets > maxOptimalSets) {
		score -= 22;
		recommendations.push({
			ua: `Занадто великий обʼєм (${totalSets} підх., ~${estimatedMinutes} хв) для твоїх параметрів (${profile.bodyWeightKg} кг, ${profile.heightCm} см) — краще скоротити до 12–${maxOptimalSets} підходів.`,
			en: `Volume (${totalSets} sets, ~${estimatedMinutes} min) is too high for your profile (${profile.bodyWeightKg} kg, ${profile.heightCm} cm) — trim to 12–${maxOptimalSets} sets.`,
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
			ua: `Тренування ідеально підігнане під твої параметри (${profile.bodyWeightKg} кг, ${profile.heightCm} см) та поточні здібності. Для прогресу додай +1–2.5 кг наступного тижня.`,
			en: `Workout fits your stats (${profile.bodyWeightKg} kg, ${profile.heightCm} cm) and abilities well. Aim for +1–2.5 kg next week.`,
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
		summaryDescription: _summaryDescription(level, badItems.length, totalSets),
		recommendations,
	};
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
): LocalizedText {
	if (level === 'good') {
		return {
			ua: `Навантаження (${totalSets} робочих підходів) оптимальне під твої поточні здібності.`,
			en: `Workload (${totalSets} working sets) matches your current abilities well.`,
		};
	}
	if (level === 'warning') {
		return {
			ua: 'План робочий, але є параметри, які краще підкоригувати під твої показники.',
			en: 'Workable plan, though a few parameters could better match your profile.',
		};
	}
	return {
		ua:
			badCount > 0
				? `Виявлено ${badCount} невідповідних вправ за твоїми здібностями або перевантаження.`
				: 'Поточний обʼєм або баланс вправ не підходить під твої параметри.',
		en:
			badCount > 0
				? `Detected ${badCount} exercise mismatches against your abilities or overload risks.`
				: 'Current volume or exercise balance is suboptimal for your profile.',
	};
}
