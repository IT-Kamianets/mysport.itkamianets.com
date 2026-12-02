import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
	appId: 'com.itkamianets.mysport',
	appName: 'mysport',
	webDir: 'dist/app/browser',
	server: {
		url: 'https://mysport.itkamianets.com',
		androidScheme: 'https',
		allowNavigation: ['mysport.itkamianets.com'],
	},
};

export default config;
