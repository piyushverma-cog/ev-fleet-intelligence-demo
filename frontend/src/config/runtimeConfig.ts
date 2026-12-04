export const runtimeConfig = {
  googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '',
  googleMapsMapId: import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() ?? '',
  dataMode: (import.meta.env.VITE_DATA_MODE === 'api' ? 'api' : 'demo') as 'demo' | 'api',
  timeZone: 'Asia/Kolkata',
};
