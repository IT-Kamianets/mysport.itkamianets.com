export type MuscleGroup =
	| 'chest'
	| 'lats'
	| 'mid-back'
	| 'lower-back'
	| 'quads'
	| 'hamstrings'
	| 'calves'
	| 'delts'
	| 'biceps'
	| 'triceps'
	| 'brachioradialis'
	| 'core';

export type ExerciseCategory = 'compound' | 'secondary' | 'isolation' | 'bodyweight';

export type QualityLevel = 'good' | 'warning' | 'bad';

export type SupplementId =
	| 'creatine'
	| 'protein'
	| 'preworkout'
	| 'bcaa'
	| 'beta-alanine'
	| 'recovery-complex';

export interface LocalizedText {
	ua: string;
	en: string;
}

export interface SupplementDefinition {
	id: SupplementId;
	name: LocalizedText;
	effectSummary: LocalizedText;
	strengthBonusPct: number;
	repToleranceBonus: number;
	recoveryBoostPct: number;
	extraSetsTolerance: number;
	cnsStrainNote?: LocalizedText;
}

export interface ExerciseDefinition {
	id: string;
	name: LocalizedText;
	muscleGroup: MuscleGroup;
	category: ExerciseCategory;
	defaultWeight: number;
	defaultReps: number;
	defaultSets: number;
	allowsZeroWeight?: boolean;
}

export interface ExerciseAbility {
	weight: number;
	reps: number;
	sets: number;
}

export interface AthleteProfile {
	bodyWeightKg: number;
	heightCm: number;
	supplements: SupplementId[];
	abilities: Record<string, ExerciseAbility>;
}

export interface MuscleFatigueInfo {
	muscleGroup: MuscleGroup;
	fatiguePct: number;
	lastTrainedDaysAgo: number;
}

export interface RecoverySnapshot {
	targetDate: string;
	readinessPct: number;
	recentWorkoutsCount: number;
	systemicFatiguePct: number;
	maxRecommendedSets: number;
	muscleFatigue: Record<MuscleGroup, MuscleFatigueInfo>;
	fatiguedMuscles: MuscleFatigueInfo[];
	activeSupplements: SupplementDefinition[];
}

export interface WorkoutExerciseEntry {
	uid: string;
	exerciseId: string;
	weight: number;
	reps: number;
	sets: number;
}

export interface ExerciseAssessment {
	level: QualityLevel;
	score: number;
	statusLabel: LocalizedText;
	reason: LocalizedText;
	suggestion?: LocalizedText;
}

export interface WorkoutAssessment {
	level: QualityLevel;
	score: number;
	totalSets: number;
	totalReps: number;
	totalVolumeKg: number;
	estimatedMinutes: number;
	badCount: number;
	warningCount: number;
	summaryTitle: LocalizedText;
	summaryDescription: LocalizedText;
	recommendations: LocalizedText[];
}

export interface SavedWorkout {
	id: string;
	date: string; // YYYY-MM-DD
	exercises: WorkoutExerciseEntry[];
	score: number;
	level: QualityLevel;
	totalVolumeKg: number;
	totalSets: number;
	createdAt: string;
}

export interface CalendarDay {
	dateStr: string; // YYYY-MM-DD
	day: number;
	inCurrentMonth: boolean;
	isToday: boolean;
}

export const SUPPLEMENTS_CATALOG: SupplementDefinition[] = [
	{
		id: 'creatine',
		name: { ua: 'Креатин моногідрат', en: 'Creatine Monohydrate' },
		effectSummary: {
			ua: '+5% силового запасу, +1–2 повтори на силових та +1 підхід до ліміту',
			en: '+5% strength reserve, +1–2 reps tolerance, and +1 working set capacity',
		},
		strengthBonusPct: 0.05,
		repToleranceBonus: 1,
		recoveryBoostPct: 0.06,
		extraSetsTolerance: 1,
	},
	{
		id: 'protein',
		name: { ua: 'Протеїн (сироватковий / казеїн)', en: 'Protein (Whey / Casein)' },
		effectSummary: {
			ua: '+20% швидше відновлення мʼязів між тренуваннями, +2 підходи до обʼєму',
			en: '+20% faster muscle recovery between sessions, +2 total sets capacity',
		},
		strengthBonusPct: 0,
		repToleranceBonus: 0,
		recoveryBoostPct: 0.2,
		extraSetsTolerance: 2,
	},
	{
		id: 'preworkout',
		name: { ua: 'Передтренувальний комплекс / Кофеїн', en: 'Pre-Workout / Caffeine' },
		effectSummary: {
			ua: '+4% гострої продуктивності, але підвищує навантаження на ЦНС при великому обʼємі',
			en: '+4% acute output boost, though high volume adds extra CNS strain',
		},
		strengthBonusPct: 0.04,
		repToleranceBonus: 1,
		recoveryBoostPct: -0.05,
		extraSetsTolerance: 0,
	},
	{
		id: 'bcaa',
		name: { ua: 'BCAA / EAA амінокислоти', en: 'BCAA / EAA Amino Acids' },
		effectSummary: {
			ua: '+10% витривалості та відновлення в обʼємних тренуваннях (+1 підхід)',
			en: '+10% recovery and intra-workout endurance (+1 set tolerance)',
		},
		strengthBonusPct: 0,
		repToleranceBonus: 1,
		recoveryBoostPct: 0.1,
		extraSetsTolerance: 1,
	},
	{
		id: 'beta-alanine',
		name: { ua: 'Бета-аланін / Цитрулін', en: 'Beta-Alanine / Citrulline' },
		effectSummary: {
			ua: '+3 повторення до порогу закислення у багатоповторній роботі та пампінгу',
			en: '+3 reps tolerance before fatigue in higher-rep hypertrophy sets',
		},
		strengthBonusPct: 0.01,
		repToleranceBonus: 3,
		recoveryBoostPct: 0.05,
		extraSetsTolerance: 1,
	},
	{
		id: 'recovery-complex',
		name: { ua: 'Омега-3 + Магній / Цинк / Віт. D', en: 'Omega-3 + Magnesium / Zinc / Vit D' },
		effectSummary: {
			ua: '+15% краще відновлення суглобів і ЦНС між сусідніми днями',
			en: '+15% joint and CNS recovery between consecutive training days',
		},
		strengthBonusPct: 0,
		repToleranceBonus: 0,
		recoveryBoostPct: 0.15,
		extraSetsTolerance: 1,
	},
];

export const SUPPLEMENTS_MAP: Record<SupplementId, SupplementDefinition> = Object.fromEntries(
	SUPPLEMENTS_CATALOG.map((item) => [item.id, item]),
) as Record<SupplementId, SupplementDefinition>;

export const MUSCLE_GROUPS_ORDER: (MuscleGroup | 'all')[] = [
	'all',
	'chest',
	'lats',
	'mid-back',
	'lower-back',
	'quads',
	'hamstrings',
	'calves',
	'delts',
	'biceps',
	'triceps',
	'brachioradialis',
	'core',
];

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup | 'all', LocalizedText> = {
	all: { ua: 'Усі', en: 'All' },
	chest: { ua: 'Груди', en: 'Chest' },
	lats: { ua: 'Найширші спини', en: 'Lats' },
	'mid-back': { ua: 'Середина спини / Трапеція', en: 'Mid Back & Traps' },
	'lower-back': { ua: 'Поперек', en: 'Lower Back' },
	quads: { ua: 'Квадрицепси', en: 'Quads' },
	hamstrings: { ua: 'Біцепс стегна / Сідниці', en: 'Hamstrings & Glutes' },
	calves: { ua: 'Литки', en: 'Calves' },
	delts: { ua: 'Дельти', en: 'Delts' },
	biceps: { ua: 'Біцепс', en: 'Biceps' },
	triceps: { ua: 'Тріцепс', en: 'Triceps' },
	brachioradialis: { ua: 'Плече-променева', en: 'Brachioradialis' },
	core: { ua: 'Прес / Кор', en: 'Abs & Core' },
};

export const EXERCISE_CATALOG: ExerciseDefinition[] = [
	// Chest
	{
		id: 'bench-press',
		name: { ua: 'Жим штанги лежачи', en: 'Barbell Bench Press' },
		muscleGroup: 'chest',
		category: 'compound',
		defaultWeight: 70,
		defaultReps: 8,
		defaultSets: 4,
	},
	{
		id: 'incline-db-press',
		name: { ua: 'Жим гантелей під кутом', en: 'Incline Dumbbell Press' },
		muscleGroup: 'chest',
		category: 'secondary',
		defaultWeight: 24,
		defaultReps: 10,
		defaultSets: 3,
	},
	{
		id: 'db-flyes',
		name: { ua: 'Розведення гантелей', en: 'Dumbbell Flyes' },
		muscleGroup: 'chest',
		category: 'isolation',
		defaultWeight: 14,
		defaultReps: 12,
		defaultSets: 3,
	},
	{
		id: 'dips',
		name: { ua: 'Віджимання на брусах', en: 'Chest / Tricep Dips' },
		muscleGroup: 'chest',
		category: 'bodyweight',
		defaultWeight: 0,
		defaultReps: 10,
		defaultSets: 3,
		allowsZeroWeight: true,
	},

	// Lats
	{
		id: 'pull-ups',
		name: { ua: 'Підтягування', en: 'Pull-ups' },
		muscleGroup: 'lats',
		category: 'bodyweight',
		defaultWeight: 0,
		defaultReps: 8,
		defaultSets: 4,
		allowsZeroWeight: true,
	},
	{
		id: 'lat-pulldown',
		name: { ua: 'Тяга верхнього блоку', en: 'Lat Pulldown' },
		muscleGroup: 'lats',
		category: 'secondary',
		defaultWeight: 55,
		defaultReps: 10,
		defaultSets: 3,
	},
	{
		id: 'straight-arm-pulldown',
		name: { ua: 'Пуловер у блоці прямими руками', en: 'Straight-Arm Pulldown' },
		muscleGroup: 'lats',
		category: 'isolation',
		defaultWeight: 25,
		defaultReps: 12,
		defaultSets: 3,
	},

	// Mid Back & Traps
	{
		id: 'barbell-row',
		name: { ua: 'Тяга штанги в нахилі', en: 'Barbell Row' },
		muscleGroup: 'mid-back',
		category: 'compound',
		defaultWeight: 65,
		defaultReps: 8,
		defaultSets: 4,
	},
	{
		id: 'seated-cable-row',
		name: { ua: 'Тяга горизонтального блоку', en: 'Seated Cable Row' },
		muscleGroup: 'mid-back',
		category: 'secondary',
		defaultWeight: 55,
		defaultReps: 10,
		defaultSets: 3,
	},
	{
		id: 'barbell-shrugs',
		name: { ua: 'Шраги зі штангою', en: 'Barbell Shrugs' },
		muscleGroup: 'mid-back',
		category: 'isolation',
		defaultWeight: 80,
		defaultReps: 12,
		defaultSets: 3,
	},

	// Lower Back
	{
		id: 'deadlift',
		name: { ua: 'Станова тяга', en: 'Deadlift' },
		muscleGroup: 'lower-back',
		category: 'compound',
		defaultWeight: 110,
		defaultReps: 5,
		defaultSets: 3,
	},
	{
		id: 'back-extension',
		name: { ua: 'Гіперекстензія', en: 'Back Extension' },
		muscleGroup: 'lower-back',
		category: 'bodyweight',
		defaultWeight: 10,
		defaultReps: 12,
		defaultSets: 3,
		allowsZeroWeight: true,
	},

	// Quads
	{
		id: 'squat',
		name: { ua: 'Присідання зі штангою', en: 'Barbell Squat' },
		muscleGroup: 'quads',
		category: 'compound',
		defaultWeight: 90,
		defaultReps: 6,
		defaultSets: 4,
	},
	{
		id: 'leg-press',
		name: { ua: 'Жим ногами', en: 'Leg Press' },
		muscleGroup: 'quads',
		category: 'secondary',
		defaultWeight: 140,
		defaultReps: 10,
		defaultSets: 3,
	},
	{
		id: 'lunges',
		name: { ua: 'Випади з гантелями', en: 'Dumbbell Lunges' },
		muscleGroup: 'quads',
		category: 'secondary',
		defaultWeight: 16,
		defaultReps: 10,
		defaultSets: 3,
		allowsZeroWeight: true,
	},
	{
		id: 'leg-extension',
		name: { ua: 'Розгинання ніг сидячи', en: 'Leg Extension' },
		muscleGroup: 'quads',
		category: 'isolation',
		defaultWeight: 45,
		defaultReps: 12,
		defaultSets: 3,
	},

	// Hamstrings & Glutes
	{
		id: 'romanian-deadlift',
		name: { ua: 'Румунська тяга', en: 'Romanian Deadlift' },
		muscleGroup: 'hamstrings',
		category: 'secondary',
		defaultWeight: 80,
		defaultReps: 8,
		defaultSets: 3,
	},
	{
		id: 'leg-curl',
		name: { ua: 'Згинання ніг лежачи', en: 'Lying Leg Curl' },
		muscleGroup: 'hamstrings',
		category: 'isolation',
		defaultWeight: 40,
		defaultReps: 12,
		defaultSets: 3,
	},
	{
		id: 'hip-thrust',
		name: { ua: 'Ягідний місток зі штангою', en: 'Barbell Hip Thrust' },
		muscleGroup: 'hamstrings',
		category: 'secondary',
		defaultWeight: 90,
		defaultReps: 10,
		defaultSets: 3,
	},

	// Calves
	{
		id: 'calf-raises',
		name: { ua: 'Підйом на носки стоячи', en: 'Standing Calf Raises' },
		muscleGroup: 'calves',
		category: 'isolation',
		defaultWeight: 60,
		defaultReps: 15,
		defaultSets: 4,
		allowsZeroWeight: true,
	},

	// Delts
	{
		id: 'overhead-press',
		name: { ua: 'Армійський жим стоячи', en: 'Overhead Press' },
		muscleGroup: 'delts',
		category: 'compound',
		defaultWeight: 45,
		defaultReps: 8,
		defaultSets: 3,
	},
	{
		id: 'lateral-raises',
		name: { ua: 'Махи гантелями в сторони', en: 'Lateral Raises' },
		muscleGroup: 'delts',
		category: 'isolation',
		defaultWeight: 10,
		defaultReps: 12,
		defaultSets: 3,
	},
	{
		id: 'rear-delt-fly',
		name: { ua: 'Зворотні розведення на задню дельту', en: 'Rear Delt Flyes' },
		muscleGroup: 'delts',
		category: 'isolation',
		defaultWeight: 8,
		defaultReps: 15,
		defaultSets: 3,
	},

	// Biceps
	{
		id: 'bicep-curl',
		name: { ua: 'Підйом штанги на біцепс', en: 'Barbell Bicep Curl' },
		muscleGroup: 'biceps',
		category: 'isolation',
		defaultWeight: 30,
		defaultReps: 10,
		defaultSets: 3,
	},
	{
		id: 'db-bicep-curl',
		name: { ua: 'Підйом гантелей на біцепс з супінацією', en: 'Supinated Dumbbell Curl' },
		muscleGroup: 'biceps',
		category: 'isolation',
		defaultWeight: 14,
		defaultReps: 10,
		defaultSets: 3,
	},

	// Triceps
	{
		id: 'skull-crushers',
		name: { ua: 'Французький жим лежачи', en: 'Skull Crushers' },
		muscleGroup: 'triceps',
		category: 'isolation',
		defaultWeight: 25,
		defaultReps: 10,
		defaultSets: 3,
	},
	{
		id: 'tricep-pushdown',
		name: { ua: 'Розгинання на блоці (тріцепс)', en: 'Tricep Pushdown' },
		muscleGroup: 'triceps',
		category: 'isolation',
		defaultWeight: 25,
		defaultReps: 12,
		defaultSets: 3,
	},
	{
		id: 'close-grip-bench',
		name: { ua: 'Жим вузьким хватом', en: 'Close-Grip Bench Press' },
		muscleGroup: 'triceps',
		category: 'secondary',
		defaultWeight: 60,
		defaultReps: 8,
		defaultSets: 3,
	},

	// Brachioradialis / Forearms
	{
		id: 'hammer-curl',
		name: { ua: 'Молоткові згинання з гантелями', en: 'Dumbbell Hammer Curls' },
		muscleGroup: 'brachioradialis',
		category: 'isolation',
		defaultWeight: 14,
		defaultReps: 10,
		defaultSets: 3,
	},
	{
		id: 'reverse-curl',
		name: { ua: 'Підйом штанги зворотним хватом', en: 'Reverse Barbell Curl' },
		muscleGroup: 'brachioradialis',
		category: 'isolation',
		defaultWeight: 20,
		defaultReps: 12,
		defaultSets: 3,
	},
	{
		id: 'wrist-curl',
		name: { ua: 'Згинання запʼясть зі штангою', en: 'Barbell Wrist Curl' },
		muscleGroup: 'brachioradialis',
		category: 'isolation',
		defaultWeight: 20,
		defaultReps: 15,
		defaultSets: 3,
	},

	// Core
	{
		id: 'crunches',
		name: { ua: 'Скручування на прес', en: 'Ab Crunches' },
		muscleGroup: 'core',
		category: 'bodyweight',
		defaultWeight: 0,
		defaultReps: 15,
		defaultSets: 3,
		allowsZeroWeight: true,
	},
	{
		id: 'hanging-leg-raise',
		name: { ua: 'Підйом ніг у висі', en: 'Hanging Leg Raises' },
		muscleGroup: 'core',
		category: 'bodyweight',
		defaultWeight: 0,
		defaultReps: 12,
		defaultSets: 3,
		allowsZeroWeight: true,
	},
];

export const EXERCISE_MAP: Record<string, ExerciseDefinition> = Object.fromEntries(
	EXERCISE_CATALOG.map((exercise) => [exercise.id, exercise]),
);
