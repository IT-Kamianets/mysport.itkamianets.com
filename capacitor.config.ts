import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
	appId: 'com.itkamianets.mysport',
	appName: 'MySport',
	webDir: 'dist/app/browser',
	server: {
		androidScheme: 'https',
	},
};

export default config;
