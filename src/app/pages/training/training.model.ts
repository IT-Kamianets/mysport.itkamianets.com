export type MuscleGroup = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'core';

export type ExerciseCategory = 'compound' | 'secondary' | 'isolation' | 'bodyweight';

export type QualityLevel = 'good' | 'warning' | 'bad';

export interface LocalizedText {
	ua: string;
	en: string;
}

export interface ExerciseDefinition {
	id: string;
	name: LocalizedText;
	muscleGroup: MuscleGroup;
	category: ExerciseCategory;
	defaultWeight: number;
	defaultReps: number;
	defaultSets: number;
	maxSensibleWeight?: number;
	allowsZeroWeight?: boolean;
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

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup | 'all', LocalizedText> = {
	all: { ua: 'Усі', en: 'All' },
	chest: { ua: 'Груди', en: 'Chest' },
	back: { ua: 'Спина', en: 'Back' },
	legs: { ua: 'Ноги', en: 'Legs' },
	shoulders: { ua: 'Плечі', en: 'Shoulders' },
	arms: { ua: 'Руки', en: 'Arms' },
	core: { ua: 'Кор', en: 'Core' },
};

export const EXERCISE_CATALOG: ExerciseDefinition[] = [
	{
		id: 'bench-press',
		name: { ua: 'Жим штанги лежачи', en: 'Barbell Bench Press' },
		muscleGroup: 'chest',
		category: 'compound',
		defaultWeight: 70,
		defaultReps: 8,
		defaultSets: 4,
		maxSensibleWeight: 220,
	},
	{
		id: 'incline-db-press',
		name: { ua: 'Жим гантелей під кутом', en: 'Incline Dumbbell Press' },
		muscleGroup: 'chest',
		category: 'secondary',
		defaultWeight: 24,
		defaultReps: 10,
		defaultSets: 3,
		maxSensibleWeight: 75,
	},
	{
		id: 'db-flyes',
		name: { ua: 'Розведення гантелей', en: 'Dumbbell Flyes' },
		muscleGroup: 'chest',
		category: 'isolation',
		defaultWeight: 14,
		defaultReps: 12,
		defaultSets: 3,
		maxSensibleWeight: 35,
	},
	{
		id: 'dips',
		name: { ua: 'Віджимання на брусах', en: 'Chest/Tricep Dips' },
		muscleGroup: 'chest',
		category: 'bodyweight',
		defaultWeight: 0,
		defaultReps: 10,
		defaultSets: 3,
		maxSensibleWeight: 80,
		allowsZeroWeight: true,
	},
	{
		id: 'deadlift',
		name: { ua: 'Станова тяга', en: 'Deadlift' },
		muscleGroup: 'back',
		category: 'compound',
		defaultWeight: 110,
		defaultReps: 5,
		defaultSets: 3,
		maxSensibleWeight: 320,
	},
	{
		id: 'pull-ups',
		name: { ua: 'Підтягування', en: 'Pull-ups' },
		muscleGroup: 'back',
		category: 'bodyweight',
		defaultWeight: 0,
		defaultReps: 8,
		defaultSets: 4,
		maxSensibleWeight: 60,
		allowsZeroWeight: true,
	},
	{
		id: 'barbell-row',
		name: { ua: 'Тяга штанги в нахилі', en: 'Barbell Row' },
		muscleGroup: 'back',
		category: 'compound',
		defaultWeight: 65,
		defaultReps: 8,
		defaultSets: 4,
		maxSensibleWeight: 180,
	},
	{
		id: 'lat-pulldown',
		name: { ua: 'Тяга верхнього блоку', en: 'Lat Pulldown' },
		muscleGroup: 'back',
		category: 'secondary',
		defaultWeight: 55,
		defaultReps: 10,
		defaultSets: 3,
		maxSensibleWeight: 140,
	},
	{
		id: 'squat',
		name: { ua: 'Присідання зі штангою', en: 'Barbell Squat' },
		muscleGroup: 'legs',
		category: 'compound',
		defaultWeight: 90,
		defaultReps: 6,
		defaultSets: 4,
		maxSensibleWeight: 280,
	},
	{
		id: 'romanian-deadlift',
		name: { ua: 'Румунська тяга', en: 'Romanian Deadlift' },
		muscleGroup: 'legs',
		category: 'secondary',
		defaultWeight: 80,
		defaultReps: 8,
		defaultSets: 3,
		maxSensibleWeight: 220,
	},
	{
		id: 'leg-press',
		name: { ua: 'Жим ногами', en: 'Leg Press' },
		muscleGroup: 'legs',
		category: 'secondary',
		defaultWeight: 140,
		defaultReps: 10,
		defaultSets: 3,
		maxSensibleWeight: 450,
	},
	{
		id: 'lunges',
		name: { ua: 'Випади з гантелями', en: 'Dumbbell Lunges' },
		muscleGroup: 'legs',
		category: 'secondary',
		defaultWeight: 16,
		defaultReps: 10,
		defaultSets: 3,
		maxSensibleWeight: 60,
		allowsZeroWeight: true,
	},
	{
		id: 'overhead-press',
		name: { ua: 'Армійський жим', en: 'Overhead Press' },
		muscleGroup: 'shoulders',
		category: 'compound',
		defaultWeight: 45,
		defaultReps: 8,
		defaultSets: 3,
		maxSensibleWeight: 140,
	},
	{
		id: 'lateral-raises',
		name: { ua: 'Махи гантелями в сторони', en: 'Lateral Raises' },
		muscleGroup: 'shoulders',
		category: 'isolation',
		defaultWeight: 10,
		defaultReps: 12,
		defaultSets: 3,
		maxSensibleWeight: 25,
	},
	{
		id: 'bicep-curl',
		name: { ua: 'Підйом штанги на біцепс', en: 'Barbell Bicep Curl' },
		muscleGroup: 'arms',
		category: 'isolation',
		defaultWeight: 30,
		defaultReps: 10,
		defaultSets: 3,
		maxSensibleWeight: 80,
	},
	{
		id: 'tricep-pushdown',
		name: { ua: 'Розгинання на блоці (трицепс)', en: 'Tricep Pushdown' },
		muscleGroup: 'arms',
		category: 'isolation',
		defaultWeight: 25,
		defaultReps: 12,
		defaultSets: 3,
		maxSensibleWeight: 85,
	},
	{
		id: 'crunches',
		name: { ua: 'Скручування на прес', en: 'Ab Crunches' },
		muscleGroup: 'core',
		category: 'bodyweight',
		defaultWeight: 0,
		defaultReps: 15,
		defaultSets: 3,
		maxSensibleWeight: 40,
		allowsZeroWeight: true,
	},
];

export const EXERCISE_MAP: Record<string, ExerciseDefinition> = Object.fromEntries(
	EXERCISE_CATALOG.map((exercise) => [exercise.id, exercise]),
);
