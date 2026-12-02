import {
	EXERCISE_MAP,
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

export function evaluateExercise(entry: WorkoutExerciseEntry): ExerciseAssessment {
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
			score: 15,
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

	if (!def.allowsZeroWeight && weight === 0) {
		return {
			level: 'bad',
			score: 25,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: 'Для цієї вправи потрібна робоча вага — 0 кг не дасть тренувального стимулу.',
				en: 'This exercise requires working weight — 0 kg provides no training stimulus.',
			},
			suggestion: {
				ua: `Вкажіть реальну робочу вагу, наприклад ${def.defaultWeight} кг.`,
				en: `Enter a realistic working weight, e.g. ${def.defaultWeight} kg.`,
			},
		};
	}

	if (def.maxSensibleWeight && weight > def.maxSensibleWeight) {
		return {
			level: 'bad',
			score: 25,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `Вага ${weight} кг занадто велика для «${def.name.ua}» — високий ризик травми або втрати техніки.`,
				en: `${weight} kg is excessively heavy for "${def.name.en}" — high risk of injury or form breakdown.`,
			},
			suggestion: {
				ua: `Зменште вагу до ${Math.round(def.maxSensibleWeight * 0.7)} кг або нижче з чистою технікою.`,
				en: `Lower the weight to ${Math.round(def.maxSensibleWeight * 0.7)} kg or less with strict form.`,
			},
		};
	}

	if (sets > 6 || (def.category === 'compound' && sets > 5)) {
		return {
			level: 'bad',
			score: 35,
			statusLabel: STATUS_LABELS.bad,
			reason: {
				ua: `${sets} підходів в одній вправі — це надмірний обʼєм («сміттєвий обʼєм»), який перевантажує ЦНС і погіршує відновлення.`,
				en: `${sets} sets on a single exercise is excessive ("junk volume"), overloading recovery and technique.`,
			},
			suggestion: {
				ua: 'Зменште кількість підходів до 3–5 робочих.',
				en: 'Reduce sets to 3–5 working sets.',
			},
		};
	}

	const categoryIssue = _evaluateCategorySpecifics(def, weight, reps, sets);
	if (categoryIssue) {
		return categoryIssue;
	}

	if (sets === 1) {
		return {
			level: 'warning',
			score: 68,
			statusLabel: STATUS_LABELS.warning,
			reason: {
				ua: 'Лише 1 робочий підхід дає слабкий тренувальний стимул (якщо це не розминка).',
				en: 'Only 1 working set provides minimal stimulus unless it is a top set.',
			},
			suggestion: {
				ua: 'Додайте ще 2–3 робочі підходи (загалом 3–4).',
				en: 'Add 2–3 more working sets (3–4 total).',
			},
		};
	}

	return {
		level: 'good',
		score: 95,
		statusLabel: STATUS_LABELS.good,
		reason: {
			ua: `Збалансовані параметри для «${def.name.ua}»: ${sets}×${reps}${weight > 0 ? ` (${weight} кг)` : ''}.`,
			en: `Well-balanced parameters for "${def.name.en}": ${sets}×${reps}${weight > 0 ? ` (${weight} kg)` : ''}.`,
		},
	};
}

function _evaluateCategorySpecifics(
	def: ExerciseDefinition,
	weight: number,
	reps: number,
	sets: number,
): ExerciseAssessment | null {
	switch (def.category) {
		case 'compound':
			if (reps > 16) {
				return {
					level: 'bad',
					score: 35,
					statusLabel: STATUS_LABELS.bad,
					reason: {
						ua: `${reps} повторень у базовій вправі створюють сильну системну втому та ламають техніку.`,
						en: `${reps} reps on a heavy compound cause excessive systemic fatigue and form breakdown.`,
					},
					suggestion: {
						ua: 'Збільште вагу та працюйте в діапазоні 5–12 повторень.',
						en: 'Increase weight slightly and aim for 5–12 reps.',
					},
				};
			}
			if (reps === 1 && sets > 3) {
				return {
					level: 'bad',
					score: 40,
					statusLabel: STATUS_LABELS.bad,
					reason: {
						ua: 'Забагато синглів (по 1 повторенню) поспіль сильно виснажують нервову систему.',
						en: 'Too many heavy singles in one session overly tax the central nervous system.',
					},
					suggestion: {
						ua: 'Знизьте вагу на 10–15% і виконуйте 3–8 повторень у підході.',
						en: 'Drop weight by 10–15% and perform 3–8 reps per set.',
					},
				};
			}
			if (reps > 12) {
				return {
					level: 'warning',
					score: 72,
					statusLabel: STATUS_LABELS.warning,
					reason: {
						ua: 'Базова вправа на 13–16 повторень більше підходить для витривалості, ніж для сили чи гіпертрофії.',
						en: '13–16 reps on a compound leans toward endurance rather than strength or hypertrophy.',
					},
					suggestion: {
						ua: 'Трохи додайте вагу й тримайте 6–12 повторень.',
						en: 'Add a bit of weight and aim for 6–12 reps.',
					},
				};
			}
			return null;

		case 'isolation':
			if (reps < 6) {
				return {
					level: 'bad',
					score: 35,
					statusLabel: STATUS_LABELS.bad,
					reason: {
						ua: `Для ізоляційної вправи ${reps} повт. з великою вагою небезпечні для суглобів і сухожиль.`,
						en: `${reps} reps on an isolation movement puts unnecessary stress on joints and tendons.`,
					},
					suggestion: {
						ua: 'Зменште вагу і робіть 8–15 повторень з контролем.',
						en: 'Lower the weight and perform 8–15 controlled reps.',
					},
				};
			}
			if (reps > 25) {
				return {
					level: 'warning',
					score: 68,
					statusLabel: STATUS_LABELS.warning,
					reason: {
						ua: 'Понад 25 повторень означає занадто легку вагу.',
						en: 'Over 25 reps indicates the weight is too light.',
					},
					suggestion: {
						ua: 'Додайте 2–5 кг і працюйте в діапазоні 10–15 повторень.',
						en: 'Add 2–5 kg and work within 10–15 reps.',
					},
				};
			}
			return null;

		case 'secondary':
			if (reps < 4) {
				return {
					level: 'warning',
					score: 65,
					statusLabel: STATUS_LABELS.warning,
					reason: {
						ua: 'Допоміжні вправи краще працюють при середній кількості повторень, а не на 1–3 рази.',
						en: 'Accessory/secondary exercises work better in moderate rep ranges than 1–3 reps.',
					},
					suggestion: {
						ua: 'Знизьте вагу до 6–12 повторень.',
						en: 'Lower weight for 6–12 reps.',
					},
				};
			}
			if (reps > 20) {
				return {
					level: 'warning',
					score: 70,
					statusLabel: STATUS_LABELS.warning,
					reason: {
						ua: 'Дуже багато повторень — навантаження недостатньо інтенсивне.',
						en: 'Very high reps — load intensity is quite low.',
					},
					suggestion: {
						ua: 'Збільште вагу та тримайте 8–15 повторень.',
						en: 'Increase weight and stay in the 8–15 rep range.',
					},
				};
			}
			return null;

		case 'bodyweight':
			if (reps > 35 && weight === 0) {
				return {
					level: 'warning',
					score: 72,
					statusLabel: STATUS_LABELS.warning,
					reason: {
						ua: 'Понад 35 повторень з власною вагою тренують переважно витривалість.',
						en: 'Over 35 bodyweight reps mostly train endurance.',
					},
					suggestion: {
						ua: 'Додайте додаткову вагу (5–15 кг), щоб залишатися в межах 8–15 повторень.',
						en: 'Add 5–15 kg of external weight to stay in the 8–15 rep range.',
					},
				};
			}
			return null;

		default:
			return null;
	}
}

export function evaluateWorkout(entries: WorkoutExerciseEntry[]): WorkoutAssessment {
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
				ua: 'Додайте вправи зі списку нижче, щоб отримати оцінку якості та рекомендації.',
				en: 'Add exercises from the list below to see the workout quality score and tips.',
			},
			recommendations: [
				{
					ua: 'Додайте 3–6 вправ (почніть з 1–2 базових, потім допоміжні та ізоляційні).',
					en: 'Add 3–6 exercises (start with 1–2 compounds, then accessories and isolations).',
				},
			],
		};
	}

	const assessments = entries.map((entry) => ({
		entry,
		def: EXERCISE_MAP[entry.exerciseId],
		result: evaluateExercise(entry),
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

	// Recommendations from individual bad/warning exercises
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
			ua: `Є дублювання вправ (${dupNamesUa}) — краще обʼєднати підходи в одну позицію або замінити на інший кут навантаження.`,
			en: `Duplicate exercises detected (${dupNamesEn}) — merge their sets or swap one for a different movement variation.`,
		});
	}

	// Total sets check
	if (totalSets < 6) {
		score -= 18;
		recommendations.push({
			ua: `Загальний обʼєм замалий (${totalSets} підх.). Для повноцінного тренування краще набрати 10–20 робочих підходів.`,
			en: `Total volume is low (${totalSets} sets). Aim for 10–20 working sets for a complete session.`,
		});
	} else if (totalSets > 24) {
		score -= 22;
		recommendations.push({
			ua: `Занадто великий обʼєм (${totalSets} підх., ~${estimatedMinutes} хв) — якість останніх підходів впаде. Краще скоротити до 14–22 підходів.`,
			en: `Total volume is very high (${totalSets} sets, ~${estimatedMinutes} min) — fatigue will hurt quality. Trim to 14–22 sets.`,
		});
	}

	// Exercise count check
	if (entries.length < 3) {
		score -= 10;
		recommendations.push({
			ua: 'У тренуванні менше 3 вправ — додайте ще 1–3 вправи для кращого балансу.',
			en: 'Fewer than 3 exercises selected — add 1–3 more exercises for better balance.',
		});
	} else if (entries.length > 8) {
		score -= 12;
		recommendations.push({
			ua: 'Понад 8 вправ в одній сесії розпорошують енергію — краще залишити 4–7 ключових вправ.',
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
			ua: 'Усі обрані вправи ізоляційні — додайте хоча б 1–2 базові вправи (жим, присідання, тягу або підтягування).',
			en: 'All selected exercises are isolations — add 1–2 compound lifts (press, squat, row, or pull-ups).',
		});
	}

	// Heavy lower-back fatigue check (Squat + Deadlift together)
	const squatSets = entries
		.filter((e) => e.exerciseId === 'squat')
		.reduce((s, e) => s + (Number(e.sets) || 0), 0);
	const deadliftSets = entries
		.filter((e) => e.exerciseId === 'deadlift' || e.exerciseId === 'romanian-deadlift')
		.reduce((s, e) => s + (Number(e.sets) || 0), 0);
	if (squatSets >= 4 && deadliftSets >= 4) {
		score -= 10;
		recommendations.push({
			ua: 'Присідання й важкі тяги разом в один день сильно навантажують поперек — краще рознести їх на різні дні або зменшити кількість підходів.',
			en: 'Heavy squats and deadlifts on the same day heavily tax the lower back — consider splitting them across days or trimming sets.',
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
			ua: 'Тренування чудово збалансоване: оптимальна кількість вправ, підходів і повторень. На наступному тижні спробуйте додати 1–2.5 кг або 1 повторення.',
			en: 'Great balance of exercises, sets, and reps. Next week, aim for progressive overload (+1–2.5 kg or +1 rep).',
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
			ua: `Навантаження (${totalSets} робочих підходів) оптимальне для прогресу та безпечного відновлення.`,
			en: `Workload (${totalSets} working sets) is well-paced for steady progress and recovery.`,
		};
	}
	if (level === 'warning') {
		return {
			ua: 'Загалом план робочий, але кілька параметрів краще підправити за порадами нижче.',
			en: 'Solid foundation, though a few parameters could be improved using the tips below.',
		};
	}
	return {
		ua:
			badCount > 0
				? `Виявлено ${badCount} проблемних вправ або небезпечне перевантаження. Перегляньте рекомендації нижче.`
				: 'Поточна структура тренування неефективна або перевантажена. Варто змінити параметри.',
		en:
			badCount > 0
				? `Detected ${badCount} problematic exercise choices or overload risks. Review the fixes below.`
				: 'Current workout volume or balance is suboptimal. Adjust the parameters below.',
	};
}
